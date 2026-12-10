import pool from "../db";
import { getRazorpay } from "../lib/razorpay";
import { toPaise } from "../lib/money";
import { addEmailJob } from "../lib/queue";
import { canMove, REFUNDABLE_STATUSES } from "../config/orderStatus";
import { releasePromotions } from "./promoService";
import { publishOrderStatus } from "../lib/events";

// ---------- Shared helpers ----------
async function lockOrder(client: any, orderNumber: string) {
  const result = await client.query(
    "SELECT o.id, o.order_number, o.status, o.guest_email, u.email AS user_email" +
    " FROM orders o LEFT JOIN users u ON u.id = o.user_id" +
    " WHERE o.order_number = $1 FOR UPDATE OF o",
    [orderNumber]
  );
  if (result.rows.length === 0) {
    return null;
  }
  return result.rows[0];
}

async function addHistory(client: any, orderId: number, fromStatus: string, toStatus: string, adminId: number, note: string | null) {
  await client.query(
    "INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, note) VALUES ($1, $2, $3, $4, $5)",
    [orderId, fromStatus, toStatus, adminId, note]
  );
}

async function restock(client: any, orderId: number) {
  await client.query(
    "UPDATE product_variants v SET stock = v.stock + oi.quantity" +
    " FROM order_items oi WHERE oi.order_id = $1 AND v.id = oi.variant_id",
    [orderId]
  );
}

// Refund the captured payment through Razorpay (full amount)
async function refundPayment(client: any, order: any, adminNote: string | null) {
  const paymentResult = await client.query(
    "SELECT id, razorpay_payment_id, amount FROM payments" +
    " WHERE order_id = $1 AND status = 'CAPTURED' ORDER BY id DESC LIMIT 1 FOR UPDATE",
    [order.id]
  );
  if (paymentResult.rows.length === 0) {
    return { ok: false, message: "No captured payment to refund" };
  }
  const payment = paymentResult.rows[0];

  let reason = "Refund by admin";
  if (adminNote !== null) {
    reason = adminNote;
  }

  const refund = await getRazorpay().payments.refund(payment.razorpay_payment_id, {
    amount: toPaise(payment.amount),
    speed: "normal",
    receipt: order.order_number,
    notes: { reason: reason }
  });

  await client.query(
    "UPDATE payments SET status = 'REFUNDED', razorpay_refund_id = $1, refunded_at = NOW(), updated_at = NOW() WHERE id = $2",
    [refund.id, payment.id]
  );
  return { ok: true, message: "Refunded", refundId: refund.id };
}

function customerEmail(order: any) {
  if (order.user_email !== null) {
    return order.user_email;
  }
  return order.guest_email;
}

// Small runner: BEGIN → work → COMMIT, or ROLLBACK on error
async function inTransaction(work: (client: any) => Promise<any>) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    if (result.ok === true) {
      await client.query("COMMIT");
    } else {
      await client.query("ROLLBACK");
    }
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// ---------- List ----------
export async function listOrders(status: string | undefined, needsRefund: boolean, cursor: number | undefined, limit: number) {
  const conditions: string[] = [];
  const params: any[] = [];

  if (status !== undefined) {
    params.push(status);
    conditions.push("o.status = $" + params.length);
  }
  if (needsRefund === true) {
    // Paid after it expired/cancelled → money taken but no order
    conditions.push("o.status = 'CANCELLED' AND EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.status = 'CAPTURED')");
  }
  if (cursor !== undefined) {
    params.push(cursor);
    conditions.push("o.id < $" + params.length);
  }

  let whereClause = "";
  if (conditions.length > 0) {
    whereClause = "WHERE " + conditions.join(" AND ");
  }

  params.push(limit + 1);
  const result = await pool.query(
    "SELECT o.id, o.order_number, o.status, o.total_amount, o.created_at, o.guest_email, u.email AS user_email" +
    " FROM orders o LEFT JOIN users u ON u.id = o.user_id " +
    whereClause + " ORDER BY o.id DESC LIMIT $" + params.length,
    params
  );
  const rows = result.rows;

  let hasMore = false;
  if (rows.length > limit) {
    hasMore = true;
    rows.pop();
  }

  const orders = [];
  for (let i = 0; i < rows.length; i++) {
    orders.push({
      orderNumber: rows[i].order_number,
      status: rows[i].status,
      total: rows[i].total_amount,
      customerEmail: customerEmail(rows[i]),
      placedAt: rows[i].created_at
    });
  }

  let nextCursor = null;
  if (hasMore === true) {
    nextCursor = rows[rows.length - 1].id;
  }
  return { orders: orders, nextCursor: nextCursor, hasMore: hasMore };
}

// ---------- Detail (admin sees more than the customer, incl. GST) ----------
export async function getOrderAdmin(orderNumber: string) {
  const orderResult = await pool.query(
    "SELECT o.*, u.email AS user_email FROM orders o LEFT JOIN users u ON u.id = o.user_id WHERE o.order_number = $1",
    [orderNumber]
  );
  if (orderResult.rows.length === 0) {
    return null;
  }
  const order = orderResult.rows[0];

  const results = await Promise.all([
    pool.query(
      "SELECT product_name, sku, size, color, price, quantity, gst_rate, taxable_amount, gst_amount" +
      " FROM order_items WHERE order_id = $1 ORDER BY id",
      [order.id]
    ),
    pool.query("SELECT razorpay_order_id, razorpay_payment_id, razorpay_refund_id, amount, status, method, refunded_at FROM payments WHERE order_id = $1 ORDER BY id", [order.id]),
    pool.query("SELECT from_status, to_status, changed_by, note, created_at FROM order_status_history WHERE order_id = $1 ORDER BY id", [order.id])
  ]);

  const totalTax = Math.round((Number(order.cgst_amount) + Number(order.sgst_amount) + Number(order.igst_amount)) * 100) / 100;

  return {
    orderNumber: order.order_number,
    status: order.status,
    customer: { email: customerEmail(order), phone: order.ship_phone, isGuest: order.user_id === null },
    shippingAddress: {
      name: order.ship_name, phone: order.ship_phone, line1: order.ship_line1, line2: order.ship_line2,
      city: order.ship_city, state: order.ship_state, pincode: order.ship_pincode
    },
    carrier: order.carrier,
    trackingNumber: order.tracking_number,
    subtotal: order.subtotal,
    discount: order.discount,
    shippingFee: order.shipping_fee,
    shippingDiscount: order.shipping_discount,
    total: order.total_amount,
    tax: {
      type: order.tax_type,                // INTRA (CGST+SGST) or INTER (IGST); null for old orders
      taxableTotal: order.taxable_total,
      cgst: order.cgst_amount,
      sgst: order.sgst_amount,
      igst: order.igst_amount,
      shippingGst: order.shipping_gst,
      totalTax: totalTax
    },
    placedAt: order.created_at,
    items: results[0].rows,
    payments: results[1].rows,
    history: results[2].rows
  };
}

// ---------- Ship: PAID → SHIPPED ----------
export async function shipOrder(orderNumber: string, adminId: number, carrier: string, trackingNumber: string, note: string | null) {
  let emailData = null;

  const result = await inTransaction(async function (client) {
    const order = await lockOrder(client, orderNumber);
    if (order === null) {
      return { ok: false, status: 404, message: "Order not found" };
    }
    if (canMove(order.status, "SHIPPED") === false) {
      return { ok: false, status: 409, message: "Cannot ship an order that is " + order.status };
    }

    await client.query(
      "UPDATE orders SET status = 'SHIPPED', carrier = $1, tracking_number = $2, updated_at = NOW() WHERE id = $3",
      [carrier, trackingNumber, order.id]
    );
    await addHistory(client, order.id, order.status, "SHIPPED", adminId, note);

    emailData = { email: customerEmail(order), orderNumber: orderNumber, status: "SHIPPED", carrier: carrier, trackingNumber: trackingNumber };
    return { ok: true, status: 200, message: "Order shipped" };
  });

  if (result.ok === true && emailData !== null) {
    await addEmailJob("order_status", emailData);
    await publishOrderStatus(orderNumber);
  }
  return result;
}

// ---------- Deliver: SHIPPED → DELIVERED ----------
export async function deliverOrder(orderNumber: string, adminId: number, note: string | null) {
  let emailData = null;

  const result = await inTransaction(async function (client) {
    const order = await lockOrder(client, orderNumber);
    if (order === null) {
      return { ok: false, status: 404, message: "Order not found" };
    }
    if (canMove(order.status, "DELIVERED") === false) {
      return { ok: false, status: 409, message: "Cannot deliver an order that is " + order.status };
    }

    await client.query("UPDATE orders SET status = 'DELIVERED', updated_at = NOW() WHERE id = $1", [order.id]);
    await addHistory(client, order.id, order.status, "DELIVERED", adminId, note);

    emailData = { email: customerEmail(order), orderNumber: orderNumber, status: "DELIVERED" };
    return { ok: true, status: 200, message: "Order delivered" };
  });

  if (result.ok === true && emailData !== null) {
    await addEmailJob("order_status", emailData);
    await publishOrderStatus(orderNumber);       // FIX: customer page updates live
  }
  return result;
}

// ---------- Cancel: PENDING/PAID → CANCELLED (+ restock, + refund if paid) ----------
export async function cancelOrder(orderNumber: string, adminId: number, note: string | null) {
  let emailData = null;

  const result = await inTransaction(async function (client) {
    const order = await lockOrder(client, orderNumber);
    if (order === null) {
      return { ok: false, status: 404, message: "Order not found" };
    }
    if (canMove(order.status, "CANCELLED") === false) {
      return { ok: false, status: 409, message: "Cannot cancel an order that is " + order.status };
    }

    let refunded = false;
    if (order.status === "PAID") {
      const refund = await refundPayment(client, order, note);
      if (refund.ok === false) {
        return { ok: false, status: 409, message: refund.message };
      }
      refunded = true;
    }

    await client.query(
      "UPDATE orders SET status = 'CANCELLED', expires_at = NULL, updated_at = NOW() WHERE id = $1",
      [order.id]
    );
    await restock(client, order.id);               // not shipped yet → stock goes back
    await releasePromotions(client, order.id);     // promo uses go back
    await addHistory(client, order.id, order.status, "CANCELLED", adminId, note);

    emailData = { email: customerEmail(order), orderNumber: orderNumber, status: "CANCELLED", refunded: refunded };

    let message = "Order cancelled";
    if (refunded) {
      message = "Order cancelled and refunded";
    }
    return { ok: true, status: 200, message: message };
  });

  if (result.ok === true && emailData !== null) {
    await addEmailJob("order_status", emailData);
    await publishOrderStatus(orderNumber);       // FIX: customer page updates live
  }
  return result;
}

// ---------- Refund: captured payment → REFUNDED ----------
export async function refundOrder(orderNumber: string, adminId: number, note: string | null) {
  let emailData = null;

  const result = await inTransaction(async function (client) {
    const order = await lockOrder(client, orderNumber);
    if (order === null) {
      return { ok: false, status: 404, message: "Order not found" };
    }
    if (REFUNDABLE_STATUSES.indexOf(order.status) === -1) {
      return { ok: false, status: 409, message: "Cannot refund an order that is " + order.status };
    }

    const refund = await refundPayment(client, order, note);
    if (refund.ok === false) {
      return { ok: false, status: 409, message: refund.message };
    }

    // CANCELLED stays CANCELLED (e.g. paid after expiry); others become REFUNDED
    let newStatus = "REFUNDED";
    if (order.status === "CANCELLED") {
      newStatus = "CANCELLED";
    } else {
      await client.query("UPDATE orders SET status = 'REFUNDED', updated_at = NOW() WHERE id = $1", [order.id]);
      if (order.status === "PAID") {
        await restock(client, order.id);             // never shipped → stock goes back
      }
    }

    let historyNote = "Refund";
    if (note !== null) {
      historyNote = "Refund: " + note;
    }
    await addHistory(client, order.id, order.status, newStatus, adminId, historyNote);

    emailData = { email: customerEmail(order), orderNumber: orderNumber, status: "REFUNDED" };
    return { ok: true, status: 200, message: "Refund started", refundId: refund.refundId };
  });

  if (result.ok === true && emailData !== null) {
    await addEmailJob("order_status", emailData);
    await publishOrderStatus(orderNumber);       // FIX: customer page updates live
  }
  return result;
}