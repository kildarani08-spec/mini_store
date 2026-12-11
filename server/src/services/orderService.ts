import crypto from "crypto";
import pool from "../db";
import { toPaise, toRupees } from "../lib/money";
import { priceCart, loadCartLines, releasePromotions } from "./promoService";
import { priceWithoutPromos } from "./promoEngine";
import { publishOrderStatus } from "../lib/events";
import { calculateGst } from "../lib/gst";

// ---------- Types ----------
export type ShippingAddress = {
  name: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
};

export type PlaceOrderInput = {
  userId: number | null;
  guestEmail: string | null;
  guestPhone: string | null;
  cartId: number;
  address: ShippingAddress;
  idempotencyKey: string;
  expiryMinutes: number;
  promoCode: string | null;
  promosEnabled: boolean;
  shippingFeePaise: number;
};

// ---------- Helpers ----------

// "MS-" + 8 characters (no I, O, 0, 1 → easy to read on the phone)
const ORDER_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateOrderNumber() {
  let result = "MS-";
  for (let i = 0; i < 8; i++) {
    const index = crypto.randomInt(0, ORDER_CHARS.length);
    result = result + ORDER_CHARS[index];
  }
  return result;
}

// Our warehouse state decides CGST+SGST (same state) or IGST (other state)
function warehouseState() {
  const value = process.env.WAREHOUSE_STATE;
  if (value === undefined || value === "") {
    return "Karnataka";
  }
  return value;
}

async function findOrderByKey(idempotencyKey: string) {
  const result = await pool.query(
    "SELECT id, order_number, status, total_amount, expires_at, user_id, guest_email" +
    " FROM orders WHERE idempotency_key = $1",
    [idempotencyKey]
  );
  if (result.rows.length === 0) {
    return null;
  }
  return result.rows[0];
}

// Same key must belong to the same customer
function isSameOwner(order: any, userId: number | null, guestEmail: string | null) {
  if (userId !== null) {
    return order.user_id === userId;
  }
  return order.user_id === null && order.guest_email === guestEmail;
}

function toSummary(order: any) {
  return {
    orderId: order.id,
    orderNumber: order.order_number,
    status: order.status,
    total: order.total_amount,
    expiresAt: order.expires_at
  };
}

function formatPricing(pricing: any) {
  const offers = [];
  for (let i = 0; i < pricing.applied.length; i++) {
    offers.push({
      name: pricing.applied[i].name,
      code: pricing.applied[i].code,
      amount: toRupees(pricing.applied[i].amountPaise)
    });
  }
  return {
    itemsSubtotal: toRupees(pricing.itemsSubtotalPaise),
    itemDiscount: toRupees(pricing.itemDiscountPaise),
    shippingFee: toRupees(pricing.shippingFeePaise),
    shippingDiscount: toRupees(pricing.shippingDiscountPaise),
    total: toRupees(pricing.totalPaise),
    appliedOffers: offers
  };
}

// Saved address → only if it belongs to this user
export async function getUserAddress(userId: number, addressId: number) {
  const result = await pool.query(
    "SELECT full_name, phone, line1, line2, city, state, pincode" +
    " FROM addresses WHERE id = $1 AND user_id = $2",
    [addressId, userId]
  );
  if (result.rows.length === 0) {
    return null;
  }
  const row = result.rows[0];
  const address: ShippingAddress = {
    name: row.full_name,
    phone: row.phone,
    line1: row.line1,
    city: row.city,
    state: row.state,
    pincode: row.pincode
  };
  if (row.line2 !== null) {
    address.line2 = row.line2;
  }
  return address;
}

// ---------- PLACE ORDER ----------
export async function placeOrder(input: PlaceOrderInput) {
  // 1. Same idempotency key before? → return that order
  const existing = await findOrderByKey(input.idempotencyKey);
  if (existing !== null) {
    if (isSameOwner(existing, input.userId, input.guestEmail) === false) {
      return { ok: false, status: 409, message: "Idempotency key already used", problems: [] };
    }
    return { ok: true, status: 200, replay: true, order: toSummary(existing), pricing: null, promoWarning: null };
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 2. Load cart items + LOCK variant rows (same order every time → no deadlocks)
    const itemsResult = await client.query(
      "SELECT ci.variant_id, ci.quantity, v.stock, v.sku, v.size, v.color, p.name, p.price, p.is_active" +
      " FROM cart_items ci" +
      " JOIN product_variants v ON v.id = ci.variant_id" +
      " JOIN products p ON p.id = v.product_id" +
      " WHERE ci.cart_id = $1" +
      " ORDER BY v.id" +
      " FOR UPDATE OF v",
      [input.cartId]
    );
    const items = itemsResult.rows;

    if (items.length === 0) {
      await client.query("ROLLBACK");
      return { ok: false, status: 400, message: "Your cart is empty", problems: [] };
    }

    // 3. Stock check
    const problems: string[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const label = item.name + " (" + item.color + ", " + item.size + ")";
      if (item.is_active === false) {
        problems.push(label + " is no longer available");
        continue;
      }
      if (item.stock < item.quantity) {
        if (item.stock === 0) {
          problems.push(label + " is sold out");
        } else {
          problems.push("Only " + item.stock + " left of " + label);
        }
      }
    }
    if (problems.length > 0) {
      await client.query("ROLLBACK");
      return { ok: false, status: 409, message: "Some items are no longer available", problems: problems };
    }

    // 4. PRICING — promo engine inside the transaction (promo rows locked)
    const customer = { userId: input.userId, guestEmail: input.guestEmail };
    let pricing: any = null;
    let promoWarning = null;

    if (input.promosEnabled === true) {
      await client.query("SAVEPOINT pricing");
      try {
        const priced = await priceCart(client, input.cartId, customer, input.promoCode, input.shippingFeePaise, true);
        pricing = priced.result;
        await client.query("RELEASE SAVEPOINT pricing");
      } catch (promoError: any) {
        // Graceful degradation: undo ONLY the promo step, keep the order going
        await client.query("ROLLBACK TO SAVEPOINT pricing");
        console.warn("Promo engine failed at checkout: " + promoError.message);
        promoWarning = "Offers couldn't be applied right now, so regular prices were used.";
      }
    } else if (input.promoCode !== null) {
      promoWarning = "Offers are paused right now, so regular prices were used.";
    }

    if (pricing === null) {
      const lines = await loadCartLines(client, input.cartId);
      pricing = priceWithoutPromos(lines, input.shippingFeePaise);
    }

    // The typed code must really apply (when the engine worked) — don't surprise the customer
    if (input.promoCode !== null && promoWarning === null && pricing.codeApplied === false) {
      await client.query("ROLLBACK");
      let reason = pricing.codeMessage;
      if (reason === null) {
        reason = "This promo code can't be applied";
      }
      return { ok: false, status: 409, message: reason, problems: [] };
    }

    // 4b. GST (prices include GST) — saved now so old invoices never change
    const gstLines = [];
    for (let i = 0; i < items.length; i++) {
      gstLines.push({
        lineTotal: Number(toRupees(toPaise(items[i].price) * items[i].quantity)),
        quantity: items[i].quantity
      });
    }
    const sameState = input.address.state.trim().toLowerCase() === warehouseState().trim().toLowerCase();
    const gst = calculateGst({
      lines: gstLines,
      discount: Number(toRupees(pricing.itemDiscountPaise)),
      shippingCharge: Number(toRupees(pricing.shippingFeePaise - pricing.shippingDiscountPaise)),
      sameState: sameState
    });

    // 5. Create the order (PENDING, expires in X minutes)
    let line2 = null;
    if (input.address.line2 !== undefined) {
      line2 = input.address.line2;
    }

    const orderResult = await client.query(
      "INSERT INTO orders (order_number, user_id, guest_email, guest_phone," +
      " ship_name, ship_phone, ship_line1, ship_line2, ship_city, ship_state, ship_pincode," +
      " subtotal, discount, shipping_fee, shipping_discount, total_amount," +
      " idempotency_key, expires_at, cart_id," +
      " tax_type, taxable_total, cgst_amount, sgst_amount, igst_amount, shipping_gst)" +
      " VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17," +
      " NOW() + make_interval(mins => $18), $19, $20, $21, $22, $23, $24, $25)" +
      " RETURNING id, order_number, status, total_amount, expires_at",
      [
        generateOrderNumber(),
        input.userId,
        input.guestEmail,
        input.guestPhone,
        input.address.name,
        input.address.phone,
        input.address.line1,
        line2,
        input.address.city,
        input.address.state,
        input.address.pincode,
        toRupees(pricing.itemsSubtotalPaise),
        toRupees(pricing.itemDiscountPaise),
        toRupees(pricing.shippingFeePaise),
        toRupees(pricing.shippingDiscountPaise),
        toRupees(pricing.totalPaise),
        input.idempotencyKey,
        input.expiryMinutes,
        input.cartId,
        gst.taxType,
        gst.taxableTotal,
        gst.cgst,
        gst.sgst,
        gst.igst,
        gst.shippingTax
      ]
    );
    const order = orderResult.rows[0];

    // 6. Order items (snapshot incl. GST) + reserve stock
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const lineGst = gst.lines[i];       // same order as items
      await client.query(
        "INSERT INTO order_items (order_id, variant_id, product_name, sku, size, color, price, quantity," +
        " gst_rate, taxable_amount, gst_amount)" +
        " VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)",
        [order.id, item.variant_id, item.name, item.sku, item.size, item.color, item.price, item.quantity,
        lineGst.rate, lineGst.taxable, lineGst.tax]
      );
      await client.query(
        "UPDATE product_variants SET stock = stock - $1 WHERE id = $2",
        [item.quantity, item.variant_id]
      );
    }

    // 7. Record promo uses (rows are locked → usage limits can't be exceeded)
    for (let i = 0; i < pricing.applied.length; i++) {
      const offer = pricing.applied[i];
      await client.query(
        "INSERT INTO promotion_redemptions (promotion_id, order_id, user_id, guest_email, discount_amount)" +
        " VALUES ($1, $2, $3, $4, $5)",
        [offer.promotionId, order.id, input.userId, input.guestEmail, toRupees(offer.amountPaise)]
      );
      await client.query(
        "UPDATE promotions SET used_count = used_count + 1 WHERE id = $1",
        [offer.promotionId]
      );
    }

    await client.query("COMMIT");
    return {
      ok: true,
      status: 201,
      replay: false,
      order: toSummary(order),
      pricing: formatPricing(pricing),
      promoWarning: promoWarning
    };
  } catch (error: any) {
    await client.query("ROLLBACK");
    // Two identical requests at the same moment → the UNIQUE key stops the 2nd → return the 1st order
    if (error.code === "23505" && error.constraint === "orders_idempotency_key_key") {
      const again = await findOrderByKey(input.idempotencyKey);
      if (again !== null && isSameOwner(again, input.userId, input.guestEmail)) {
        return { ok: true, status: 200, replay: true, order: toSummary(again), pricing: null, promoWarning: null };
      }
    }
    throw error;
  } finally {
    client.release();
  }
}

// ---------- EXPIRE ORDER (called by the order worker after 15 min) ----------
export async function expireOrder(orderId: number) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1. Lock the order (FIX: also read order_number for the live update)
    const orderResult = await client.query(
      "SELECT id, order_number, status FROM orders WHERE id = $1 FOR UPDATE",
      [orderId]
    );
    if (orderResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return false;
    }

    // 2. Already paid or cancelled → nothing to do
    if (orderResult.rows[0].status !== "PENDING") {
      await client.query("ROLLBACK");
      return false;
    }

    // 3. Cancel the order
    await client.query(
      "UPDATE orders SET status = 'CANCELLED', updated_at = NOW() WHERE id = $1",
      [orderId]
    );

    // 4. Give the reserved stock back
    await client.query(
      "UPDATE product_variants v SET stock = v.stock + oi.quantity" +
      " FROM order_items oi WHERE oi.order_id = $1 AND v.id = oi.variant_id",
      [orderId]
    );

    // 5. Give the promo uses back
    await releasePromotions(client, orderId);

    await client.query("COMMIT");
    await publishOrderStatus(orderResult.rows[0].order_number);
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// ---------- Order detail (shared by user + guest) ----------
// whereSql is fixed in code (never from the user), values go in params → safe
async function loadOrderDetail(whereSql: string, params: any[], fullAddress: boolean) {
  const orderResult = await pool.query(
    "SELECT o.id, o.order_number, o.status, o.created_at, o.expires_at," +
    " o.subtotal, o.discount, o.shipping_fee, o.shipping_discount, o.total_amount," +
    " o.cgst_amount, o.sgst_amount, o.igst_amount," +
    " o.ship_name, o.ship_phone, o.ship_line1, o.ship_line2, o.ship_city, o.ship_state, o.ship_pincode" +
    " FROM orders o WHERE " + whereSql,
    params
  );
  if (orderResult.rows.length === 0) {
    return null;
  }
  const order = orderResult.rows[0];

  const itemsResult = await pool.query(
    "SELECT product_name, sku, size, color, price, quantity FROM order_items WHERE order_id = $1 ORDER BY id",
    [order.id]
  );
  const paymentResult = await pool.query(
    "SELECT status, method FROM payments WHERE order_id = $1 ORDER BY id DESC LIMIT 1",
    [order.id]
  );

  const items = [];
  for (let i = 0; i < itemsResult.rows.length; i++) {
    const row = itemsResult.rows[i];
    items.push({
      name: row.product_name,
      sku: row.sku,
      size: row.size,
      color: row.color,
      price: row.price,
      quantity: row.quantity,
      lineTotal: toRupees(toPaise(row.price) * row.quantity)
    });
  }

  let payment = null;
  if (paymentResult.rows.length > 0) {
    payment = { status: paymentResult.rows[0].status, method: paymentResult.rows[0].method };
  }

  let shippingAddress = null;
  if (fullAddress === true) {
    shippingAddress = {
      name: order.ship_name,
      phone: order.ship_phone,
      line1: order.ship_line1,
      line2: order.ship_line2,
      city: order.ship_city,
      state: order.ship_state,
      pincode: order.ship_pincode
    };
  } else {
    // Public tracking page: show only what's needed
    shippingAddress = {
      name: order.ship_name,
      city: order.ship_city,
      state: order.ship_state,
      pincode: order.ship_pincode
    };
  }

  // Customer sees one number: "Includes GST ₹71.38"
  const taxTotal = Math.round((Number(order.cgst_amount) + Number(order.sgst_amount) + Number(order.igst_amount)) * 100) / 100;

  return {
    orderNumber: order.order_number,
    status: order.status,
    placedAt: order.created_at,
    expiresAt: order.expires_at,
    items: items,
    subtotal: order.subtotal,
    discount: order.discount,
    shippingFee: order.shipping_fee,
    shippingDiscount: order.shipping_discount,
    total: order.total_amount,
    taxTotal: taxTotal,
    payment: payment,
    shippingAddress: shippingAddress
  };
}

export async function getOrderForUser(orderNumber: string, userId: number) {
  return loadOrderDetail("o.order_number = $1 AND o.user_id = $2", [orderNumber, userId], true);
}

export async function getOrderForGuest(orderNumber: string, email: string) {
  // Match the order number AND the email on the order:
  // - guest order  → guest_email (ignore capitals/spaces)
  // - user order   → the account's email
  return loadOrderDetail(
    "o.order_number = $1 AND (" +
    "LOWER(TRIM(o.guest_email)) = $2 " +
    "OR o.user_id IN (SELECT id FROM users WHERE LOWER(email) = $2)" +
    ")",
    [orderNumber.toUpperCase(), email],
    false
  );
}

// ---------- My Orders (only orders that were actually paid) ----------
export async function listUserOrders(userId: number, cursor: number | undefined, limit: number) {
  const params: any[] = [userId];
  let cursorSql = "";
  if (cursor !== undefined) {
    params.push(cursor);
    cursorSql = " AND o.id < $" + params.length;
  }
  params.push(limit + 1);
  const limitIndex = params.length;

  const result = await pool.query(
    "SELECT o.id, o.order_number, o.status, o.total_amount, o.created_at," +
    " (SELECT COALESCE(SUM(oi.quantity), 0) FROM order_items oi WHERE oi.order_id = o.id) AS item_count" +
    " FROM orders o" +
    " WHERE o.user_id = $1" +
    " AND EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.status IN ('CAPTURED', 'REFUNDED'))" +
    cursorSql +
    " ORDER BY o.id DESC LIMIT $" + limitIndex,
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
      itemCount: Number(rows[i].item_count),
      placedAt: rows[i].created_at
    });
  }

  let nextCursor = null;
  if (hasMore === true) {
    nextCursor = rows[rows.length - 1].id;
  }

  return { orders: orders, nextCursor: nextCursor, hasMore: hasMore };
}