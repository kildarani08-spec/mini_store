import { toPaise } from "../lib/money";
import { calculatePromotions, EngineLine, EnginePromo } from "./promoEngine";

export type PromoCustomer = {
  userId: number | null;
  guestEmail: string | null;
};

// Cart lines with category + parent category
export async function loadCartLines(db: any, cartId: number) {
  const result = await db.query(
    "SELECT ci.id, p.category_id, c.parent_id, p.price, ci.quantity" +
    " FROM cart_items ci" +
    " JOIN product_variants v ON v.id = ci.variant_id" +
    " JOIN products p ON p.id = v.product_id" +
    " JOIN categories c ON c.id = p.category_id" +
    " WHERE ci.cart_id = $1 ORDER BY ci.id",
    [cartId]
  );
  const lines: EngineLine[] = [];
  for (let i = 0; i < result.rows.length; i++) {
    const row = result.rows[i];
    lines.push({
      lineId: row.id,
      categoryId: row.category_id,
      parentCategoryId: row.parent_id,
      unitPaise: toPaise(row.price),
      quantity: row.quantity
    });
  }
  return lines;
}

function numberOrNull(value: any) {
  if (value === null) {
    return null;
  }
  return Number(value);
}

function paiseOrNull(value: any) {
  if (value === null) {
    return null;
  }
  return toPaise(value);
}

// Active + in date window + (automatic OR the typed code). lockRows = true at Place Order.
export async function loadCandidatePromos(db: any, enteredCode: string | null, lockRows: boolean) {
  let sql =
    "SELECT * FROM promotions" +
    " WHERE is_active = TRUE" +
    " AND starts_at <= NOW()" +
    " AND (ends_at IS NULL OR ends_at > NOW())" +
    " AND (trigger_type = 'AUTOMATIC' OR UPPER(code) = UPPER($1::text))" +
    " ORDER BY id";
  if (lockRows === true) {
    sql = sql + " FOR UPDATE";
  }
  let codeParam = null;
  if (enteredCode !== null) {
    codeParam = enteredCode.trim();
  }
  const promoResult = await db.query(sql, [codeParam]);

  const promos: EnginePromo[] = [];
  const ids: number[] = [];
  for (let i = 0; i < promoResult.rows.length; i++) {
    const row = promoResult.rows[i];
    ids.push(row.id);
    promos.push({
      id: row.id,
      name: row.name,
      code: row.code,
      triggerType: row.trigger_type,
      discountType: row.discount_type,
      discountValue: numberOrNull(row.discount_value),
      maxDiscountPaise: paiseOrNull(row.max_discount),
      bundleQuantity: row.bundle_quantity,
      bundlePricePaise: paiseOrNull(row.bundle_price),
      minOrderPaise: toPaise(row.min_order_amount),
      combinable: row.combinable,
      priority: row.priority,
      firstOrderOnly: row.first_order_only,
      loggedInOnly: row.logged_in_only,
      usageLimit: row.usage_limit,
      usedCount: row.used_count,
      perCustomerLimit: row.per_customer_limit,
      customerUses: 0,
      includeCategoryIds: [],
      excludeCategoryIds: []
    });
  }

  if (ids.length > 0) {
    const categoryResult = await db.query(
      "SELECT promotion_id, category_id, rule FROM promotion_categories WHERE promotion_id = ANY($1::int[])",
      [ids]
    );
    for (let i = 0; i < categoryResult.rows.length; i++) {
      const row = categoryResult.rows[i];
      for (let j = 0; j < promos.length; j++) {
        if (promos[j].id === row.promotion_id) {
          if (row.rule === "INCLUDE") {
            promos[j].includeCategoryIds.push(row.category_id);
          } else {
            promos[j].excludeCategoryIds.push(row.category_id);
          }
        }
      }
    }
  }
  return promos;
}

// How many times has THIS customer used each promo?
async function attachCustomerUses(db: any, promos: EnginePromo[], customer: PromoCustomer) {
  if (promos.length === 0) {
    return;
  }
  if (customer.userId === null && customer.guestEmail === null) {
    return;                                    // unknown guest → checked again at Place Order
  }
  const ids: number[] = [];
  for (let i = 0; i < promos.length; i++) {
    ids.push(promos[i].id);
  }
  const result = await db.query(
    "SELECT promotion_id, COUNT(*) AS uses FROM promotion_redemptions" +
    " WHERE promotion_id = ANY($1::int[]) AND (user_id = $2 OR guest_email = $3)" +
    " GROUP BY promotion_id",
    [ids, customer.userId, customer.guestEmail]
  );
  for (let i = 0; i < result.rows.length; i++) {
    for (let j = 0; j < promos.length; j++) {
      if (promos[j].id === result.rows[i].promotion_id) {
        promos[j].customerUses = Number(result.rows[i].uses);
      }
    }
  }
}

// First order = no paid order before
async function checkFirstOrder(db: any, customer: PromoCustomer) {
  const paidCheck = " AND EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.status IN ('CAPTURED', 'REFUNDED')) LIMIT 1";
  let result = null;
  if (customer.userId !== null) {
    result = await db.query("SELECT 1 FROM orders o WHERE o.user_id = $1" + paidCheck, [customer.userId]);
  } else if (customer.guestEmail !== null) {
    result = await db.query("SELECT 1 FROM orders o WHERE o.guest_email = $1" + paidCheck, [customer.guestEmail]);
  } else {
    return true;
  }
  return result.rows.length === 0;
}

// Load everything → run the pure engine
export async function priceCart(db: any, cartId: number, customer: PromoCustomer, enteredCode: string | null, shippingFeePaise: number, lockRows: boolean) {
  const lines = await loadCartLines(db, cartId);
  const promos = await loadCandidatePromos(db, enteredCode, lockRows);
  await attachCustomerUses(db, promos, customer);
  const isFirstOrder = await checkFirstOrder(db, customer);

  const result = calculatePromotions(lines, promos, {
    isLoggedIn: customer.userId !== null,
    isFirstOrder: isFirstOrder,
    shippingFeePaise: shippingFeePaise,
    enteredCode: enteredCode
  });
  return { lines: lines, result: result };
}

// Give promo uses back when an order expires or is cancelled
export async function releasePromotions(client: any, orderId: number) {
  await client.query(
    "UPDATE promotions p SET used_count = GREATEST(p.used_count - 1, 0)" +
    " FROM promotion_redemptions r WHERE r.order_id = $1 AND p.id = r.promotion_id",
    [orderId]
  );
  await client.query("DELETE FROM promotion_redemptions WHERE order_id = $1", [orderId]);
}