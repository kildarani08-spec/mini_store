import pool from "../db";

const PAID_STATUSES = ["PAID", "SHIPPED", "DELIVERED"];   // money actually received
const LOW_STOCK_LIMIT = 5;

export async function getDashboard() {
  // All 5 queries run at the same time (faster than one by one)
  const results = await Promise.all([
    // 1. Today: orders + revenue
    pool.query(
      `SELECT COUNT(*) AS orders, COALESCE(SUM(total_amount), 0) AS revenue
       FROM orders
       WHERE status = ANY($1) AND created_at >= CURRENT_DATE`,
      [PAID_STATUSES]
    ),

    // 2. Last 7 days, one row per day (days with no sales → 0)
    pool.query(
      `SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
              COUNT(o.id) AS orders,
              COALESCE(SUM(o.total_amount), 0) AS revenue
       FROM generate_series((CURRENT_DATE - 6)::timestamp, CURRENT_DATE::timestamp, interval '1 day') AS d(day)
       LEFT JOIN orders o
         ON o.created_at >= d.day
        AND o.created_at < d.day + interval '1 day'
        AND o.status = ANY($1)
       GROUP BY d.day
       ORDER BY d.day`,
      [PAID_STATUSES]
    ),

    // 3. Work waiting: paid but not shipped, and unpaid (pending)
    pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'PAID') AS to_ship,
         COUNT(*) FILTER (WHERE status = 'PENDING') AS pending_payment
       FROM orders`
    ),

    // 4. Low stock variants
    pool.query(
      `SELECT v.id, v.sku, v.size, v.color, v.stock, p.id AS product_id, p.name
       FROM product_variants v
       JOIN products p ON p.id = v.product_id
       WHERE v.stock <= $1
       ORDER BY v.stock ASC, p.name ASC
       LIMIT 10`,
      [LOW_STOCK_LIMIT]
    ),

    // 5. Latest 5 orders (any status)
    pool.query(
      `SELECT o.order_number, o.status, o.total_amount, o.created_at,
              COALESCE(u.name, o.ship_name) AS customer_name,
              COALESCE(u.email, o.guest_email) AS customer_email
       FROM orders o
       LEFT JOIN users u ON u.id = o.user_id
       ORDER BY o.created_at DESC
       LIMIT 5`
    )
  ]);

  const today = results[0].rows[0];
  const work = results[2].rows[0];

  // 7-day rows → numbers (Postgres sends SUM/COUNT as text)
  const last7Days = [];
  let weekRevenue = 0;
  let weekOrders = 0;
  for (let i = 0; i < results[1].rows.length; i++) {
    const row = results[1].rows[i];
    const revenue = Number(row.revenue);
    const orders = Number(row.orders);
    weekRevenue = weekRevenue + revenue;
    weekOrders = weekOrders + orders;
    last7Days.push({ day: row.day, revenue: revenue, orders: orders });
  }

  const lowStock = [];
  for (let i = 0; i < results[3].rows.length; i++) {
    const row = results[3].rows[i];
    lowStock.push({
      variantId: row.id,
      productId: row.product_id,
      name: row.name,
      sku: row.sku,
      size: row.size,
      color: row.color,
      stock: row.stock
    });
  }

  const recentOrders = [];
  for (let i = 0; i < results[4].rows.length; i++) {
    const row = results[4].rows[i];
    recentOrders.push({
      orderNumber: row.order_number,
      status: row.status,
      total: row.total_amount,
      placedAt: row.created_at,
      customerName: row.customer_name,
      customerEmail: row.customer_email
    });
  }

  return {
    today: { orders: Number(today.orders), revenue: Number(today.revenue) },
    week: { orders: weekOrders, revenue: weekRevenue },
    toShip: Number(work.to_ship),
    pendingPayment: Number(work.pending_payment),
    last7Days: last7Days,
    lowStock: lowStock,
    lowStockLimit: LOW_STOCK_LIMIT,
    recentOrders: recentOrders
  };
}