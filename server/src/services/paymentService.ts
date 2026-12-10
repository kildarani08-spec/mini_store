import pool from "../db";
import { getRazorpay } from "../lib/razorpay";
import { toPaise } from "../lib/money";
import { addEmailJob } from "../lib/queue";
import { publishOrderStatus } from "../lib/events";
// ---------- 1. Create (or reuse) a Razorpay order for our order ----------
export async function createPayment(orderNumber: string, userId: number | null, guestEmail: string | null) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Lock our order, so two "Pay" clicks can't both create a Razorpay order
    const orderResult = await client.query(
      "SELECT id, order_number, user_id, guest_email, status, total_amount, expires_at, ship_name, ship_phone" +
      " FROM orders WHERE order_number = $1 FOR UPDATE",
      [orderNumber]
    );
    if (orderResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return { ok: false, status: 404, message: "Order not found", data: null };
    }
    const order = orderResult.rows[0];

    // Ownership: user → their user_id. Guest → their email.
    let isOwner = false;
    if (userId !== null) {
      isOwner = order.user_id === userId;
    } else if (guestEmail !== null) {
      isOwner = order.user_id === null && order.guest_email === guestEmail;
    }
    if (isOwner === false) {
      await client.query("ROLLBACK");
      return { ok: false, status: 404, message: "Order not found", data: null };
    }

    if (order.status !== "PENDING") {
      await client.query("ROLLBACK");
      return { ok: false, status: 409, message: "This order is already " + order.status.toLowerCase(), data: null };
    }
    if (new Date(order.expires_at).getTime() < Date.now()) {
      await client.query("ROLLBACK");
      return { ok: false, status: 409, message: "This order has expired. Please place it again.", data: null };
    }

    const amountPaise = toPaise(order.total_amount);
    let razorpayOrderId = null;

    // Idempotency: reuse an unpaid Razorpay order if one exists
    const existing = await client.query(
      "SELECT razorpay_order_id FROM payments WHERE order_id = $1 AND status = 'CREATED' ORDER BY id DESC LIMIT 1",
      [order.id]
    );

    if (existing.rows.length > 0) {
      razorpayOrderId = existing.rows[0].razorpay_order_id;
    } else {
      const razorpayOrder = await getRazorpay().orders.create({
        amount: amountPaise,                 // ALWAYS from our DB, never from the browser
        currency: "INR",
        receipt: order.order_number,
        notes: { orderId: String(order.id) }
      });
      razorpayOrderId = razorpayOrder.id;

      await client.query(
        "INSERT INTO payments (order_id, razorpay_order_id, amount) VALUES ($1, $2, $3)",
        [order.id, razorpayOrderId, order.total_amount]
      );
    }

    await client.query("COMMIT");

    let prefillEmail = guestEmail;
    if (prefillEmail === null) {
      prefillEmail = "";
    }

    return {
      ok: true,
      status: 200,
      message: "",
      data: {
        keyId: process.env.RAZORPAY_KEY_ID,     // Key ID is safe for the browser (never the secret)
        razorpayOrderId: razorpayOrderId,
        amount: amountPaise,
        currency: "INR",
        orderNumber: order.order_number,
        prefill: { name: order.ship_name, contact: order.ship_phone, email: prefillEmail }
      }
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// ---------- 2. Mark PAID (called by /verify AND by the webhook — safe to call twice) ----------
export async function markOrderPaid(razorpayOrderId: string, razorpayPaymentId: string, method: string | null) {
  const client = await pool.connect();
  let emailTo = null;
  let orderNumber = null;

  try {
    await client.query("BEGIN");

    const paymentResult = await client.query(
      "SELECT id, order_id FROM payments WHERE razorpay_order_id = $1 FOR UPDATE",
      [razorpayOrderId]
    );
    if (paymentResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return { ok: false, message: "Unknown payment" };
    }
    const payment = paymentResult.rows[0];

    const orderResult = await client.query(
      "SELECT o.id, o.order_number, o.status, o.cart_id, o.guest_email, u.email AS user_email" +
      " FROM orders o LEFT JOIN users u ON u.id = o.user_id" +
      " WHERE o.id = $1 FOR UPDATE OF o",
      [payment.order_id]
    );
    const order = orderResult.rows[0];
    orderNumber = order.order_number;

    // Already PAID (the other path got here first) → nothing to do
    if (order.status === "PAID") {
      if (method !== null) {
        await client.query("UPDATE payments SET method = COALESCE(method, $1) WHERE id = $2", [method, payment.id]);
      }
      await client.query("COMMIT");
      return { ok: true, message: "Already paid", orderNumber: orderNumber };
    }

    await client.query(
      "UPDATE payments SET status = 'CAPTURED', razorpay_payment_id = $1, method = $2, updated_at = NOW() WHERE id = $3",
      [razorpayPaymentId, method, payment.id]
    );

    // Paid AFTER the order expired and stock was released → needs a refund
    if (order.status === "CANCELLED") {
      await client.query("COMMIT");
      console.warn("ALERT: payment received for CANCELLED order " + orderNumber + " → refund needed");
      return { ok: true, message: "Order had expired; refund needed", orderNumber: orderNumber };
    }

    // PENDING → PAID
    await client.query(
      "UPDATE orders SET status = 'PAID', expires_at = NULL, updated_at = NOW() WHERE id = $1",
      [order.id]
    );

    // Remove ONLY the purchased items from the cart (the cart may have new items since)
    if (order.cart_id !== null) {
      await client.query(
        "DELETE FROM cart_items WHERE cart_id = $1" +
        " AND variant_id IN (SELECT variant_id FROM order_items WHERE order_id = $2)",
        [order.cart_id, order.id]
      );
    }

    await client.query("COMMIT");

    if (order.user_email !== null) {
      emailTo = order.user_email;
    } else {
      emailTo = order.guest_email;
    }
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  // After COMMIT: queue the confirmation email
  if (emailTo !== null) {
    await addEmailJob("order_confirmation", { email: emailTo, orderNumber: orderNumber });
       await publishOrderStatus(orderNumber);
  }
  return { ok: true, message: "Paid", orderNumber: orderNumber };
}
    
// ---------- 3. Payment failed (order stays PENDING so the customer can retry) ----------
export async function markPaymentFailed(razorpayOrderId: string, reason: string) {
  await pool.query(
    "UPDATE payments SET status = 'FAILED', updated_at = NOW() WHERE razorpay_order_id = $1 AND status = 'CREATED'",
    [razorpayOrderId]
  );
  console.log("Payment failed for " + razorpayOrderId + ": " + reason);
}
// ---------- 4. Reconciliation: catch payments where verify + webhook were both missed ----------
export async function reconcilePayments() {
  const result = await pool.query(
    "SELECT p.razorpay_order_id FROM payments p" +
    " JOIN orders o ON o.id = p.order_id" +
    " WHERE p.status IN ('CREATED', 'FAILED')" +
    " AND o.status IN ('PENDING', 'CANCELLED')" +
    " AND p.created_at < NOW() - INTERVAL '2 minutes'" +     // give the webhook time first
    " AND p.created_at > NOW() - INTERVAL '1 day'" +
    " ORDER BY p.id LIMIT 50"
  );

  let fixed = 0;

  for (let i = 0; i < result.rows.length; i++) {
    const razorpayOrderId = result.rows[i].razorpay_order_id;

    try {
      // Ask Razorpay: all payment attempts for this Razorpay order
      const response = await getRazorpay().orders.fetchPayments(razorpayOrderId);
      const attempts = response.items;

      let captured = null;
      for (let j = 0; j < attempts.length; j++) {
        if (attempts[j].status === "captured") {
          captured = attempts[j];
        }
      }

      if (captured !== null) {
        await markOrderPaid(razorpayOrderId, captured.id, captured.method);
        fixed = fixed + 1;
        console.log("Reconciled: " + razorpayOrderId + " was paid (webhook missed)");
      }
    } catch (error: any) {
      // One failure must not stop the others
      console.log("Reconcile check failed for " + razorpayOrderId + ": " + error.message);
    }
  }

  return { checked: result.rows.length, fixed: fixed };
}