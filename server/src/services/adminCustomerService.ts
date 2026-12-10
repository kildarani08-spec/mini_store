import pool from "../db";

// Money really received (cancelled / refunded don't count)
const PAID_STATUSES = ["PAID", "SHIPPED", "DELIVERED"];

// Sort options → fixed SQL (never built from user text)
const SORT_SQL: Record<string, string> = {
  newest: "u.created_at DESC, u.id DESC",
  spent: "total_spent DESC, u.id DESC",
  orders: "order_count DESC, u.id DESC"
};

// ---------- List ----------
export async function listCustomers(filters: { search?: string; sort: string; page: number; limit: number }) {
  const params: any[] = [PAID_STATUSES];
  let whereSql = "";

  if (filters.search !== undefined && filters.search !== "") {
    const escaped = filters.search.replace(/[\\%_]/g, function (character) {
      return "\\" + character;
    });
    params.push("%" + escaped + "%");
    whereSql = "WHERE (u.name ILIKE $" + params.length + " OR u.email ILIKE $" + params.length + ")";
  }

  params.push(filters.limit);
  const limitParam = params.length;
  params.push((filters.page - 1) * filters.limit);
  const offsetParam = params.length;

  const result = await pool.query(
    `SELECT u.id, u.name, u.email, u.phone, u.role, u.created_at,
            COALESCE(s.order_count, 0) AS order_count,
            COALESCE(s.total_spent, 0) AS total_spent,
            s.last_order_at,
            COUNT(*) OVER () AS total_count
     FROM users u
     LEFT JOIN (
       SELECT user_id, COUNT(*) AS order_count, SUM(total_amount) AS total_spent, MAX(created_at) AS last_order_at
       FROM orders
       WHERE user_id IS NOT NULL AND status = ANY($1)
       GROUP BY user_id
     ) s ON s.user_id = u.id
     ${whereSql}
     ORDER BY ${SORT_SQL[filters.sort]}
     LIMIT $${limitParam} OFFSET $${offsetParam}`,
    params
  );

  const customers = [];
  for (let i = 0; i < result.rows.length; i++) {
    const row = result.rows[i];
    customers.push({
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      role: row.role,
      joinedAt: row.created_at,
      orderCount: Number(row.order_count),
      totalSpent: Number(row.total_spent),
      lastOrderAt: row.last_order_at
    });
  }

  let total = 0;
  if (result.rows.length > 0) {
    total = Number(result.rows[0].total_count);
  }
  let totalPages = Math.ceil(total / filters.limit);
  if (totalPages < 1) {
    totalPages = 1;
  }

  return { customers: customers, total: total, page: filters.page, totalPages: totalPages };
}

// ---------- One customer ----------
export async function getCustomer(id: number) {
  // Never select password_hash
  const userResult = await pool.query(
    "SELECT id, name, email, phone, role, created_at FROM users WHERE id = $1",
    [id]
  );
  if (userResult.rows.length === 0) {
    return null;
  }
  const user = userResult.rows[0];

  const results = await Promise.all([
    // Stats from paid orders
    pool.query(
      `SELECT COUNT(*) AS order_count, COALESCE(SUM(total_amount), 0) AS total_spent,
              MIN(created_at) AS first_order_at, MAX(created_at) AS last_order_at
       FROM orders WHERE user_id = $1 AND status = ANY($2)`,
      [id, PAID_STATUSES]
    ),
    // Latest 20 orders (any status, so admin sees cancelled ones too)
    pool.query(
      `SELECT o.order_number, o.status, o.total_amount, o.created_at,
              (SELECT COALESCE(SUM(oi.quantity), 0) FROM order_items oi WHERE oi.order_id = o.id) AS item_count
       FROM orders o WHERE o.user_id = $1
       ORDER BY o.id DESC LIMIT 20`,
      [id]
    ),
    // Saved addresses
    pool.query("SELECT * FROM addresses WHERE user_id = $1 ORDER BY id", [id])
  ]);

  const stats = results[0].rows[0];
  const orderCount = Number(stats.order_count);
  const totalSpent = Number(stats.total_spent);
  let averageOrder = 0;
  if (orderCount > 0) {
    averageOrder = Math.round((totalSpent / orderCount) * 100) / 100;
  }

  const orders = [];
  for (let i = 0; i < results[1].rows.length; i++) {
    const row = results[1].rows[i];
    orders.push({
      orderNumber: row.order_number,
      status: row.status,
      total: row.total_amount,
      placedAt: row.created_at,
      itemCount: Number(row.item_count)
    });
  }

  const addresses = [];
  for (let i = 0; i < results[2].rows.length; i++) {
    const row = results[2].rows[i];
    let isDefault = false;
    if (row.is_default === true) {
      isDefault = true;
    }
    addresses.push({
      id: row.id,
      name: row.full_name,
      phone: row.phone,
      line1: row.line1,
      line2: row.line2,
      city: row.city,
      state: row.state,
      pincode: row.pincode,
      isDefault: isDefault
    });
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    joinedAt: user.created_at,
    stats: {
      orderCount: orderCount,
      totalSpent: totalSpent,
      averageOrder: averageOrder,
      firstOrderAt: stats.first_order_at,
      lastOrderAt: stats.last_order_at
    },
    orders: orders,
    addresses: addresses
  };
}