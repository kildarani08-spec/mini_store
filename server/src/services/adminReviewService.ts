import pool from "../db";

const THUMB_SQL =
  "(SELECT i.image_path FROM product_images i WHERE i.product_id = p.id ORDER BY i.sort_order, i.id LIMIT 1) AS thumbnail";

export async function listReviews(filters: any) {
  const conditions: string[] = [];
  const params: any[] = [];

  if (filters.status !== "ALL") {
    params.push(filters.status);
    conditions.push("r.status = $" + params.length);
  }
  if (filters.rating !== undefined) {
    params.push(filters.rating);
    conditions.push("r.rating = $" + params.length);
  }

  let where = "";
  if (conditions.length > 0) {
    where = " WHERE " + conditions.join(" AND ");
  }

  params.push(filters.limit);
  const limitParam = "$" + params.length;
  params.push((filters.page - 1) * filters.limit);
  const offsetParam = "$" + params.length;

  const result = await pool.query(
    "SELECT r.id, r.rating, r.title, r.comment, r.fit, r.verified_purchase, r.status, r.helpful_count, r.created_at," +
    " p.id AS product_id, p.name AS product_name, " + THUMB_SQL + "," +
    " u.id AS user_id, u.name AS customer_name, u.email AS customer_email," +
    " COUNT(*) OVER() AS total_count" +
    " FROM reviews r" +
    " JOIN products p ON p.id = r.product_id" +
    " JOIN users u ON u.id = r.user_id" +
    where +
    " ORDER BY r.created_at DESC, r.id DESC" +
    " LIMIT " + limitParam + " OFFSET " + offsetParam,
    params
  );

  let total = 0;
  if (result.rows.length > 0) {
    total = Number(result.rows[0].total_count);
  }

  // Numbers for the tabs: Pending (3), Approved (1)...
  const countResult = await pool.query("SELECT status, COUNT(*) AS count FROM reviews GROUP BY status");
  const counts: Record<string, number> = { PENDING: 0, APPROVED: 0, REJECTED: 0, ALL: 0 };
  for (let i = 0; i < countResult.rows.length; i++) {
    const count = Number(countResult.rows[i].count);
    counts[countResult.rows[i].status] = count;
    counts.ALL = counts.ALL + count;
  }

  return {
    reviews: result.rows,
    total: total,
    page: filters.page,
    limit: filters.limit,
    counts: counts
  };
}
// Recount one product's totals from APPROVED reviews (always correct, never -1)
export async function recalculateForReview(reviewId: number) {
  const found = await pool.query("SELECT product_id FROM reviews WHERE id = $1", [reviewId]);
  if (found.rows.length === 0) {
    return;
  }
  const productId = found.rows[0].product_id;
  await pool.query(
    "INSERT INTO review_summaries (product_id, review_count, rating_sum, star_1, star_2, star_3, star_4, star_5, fit_small, fit_true, fit_large)" +
    " SELECT $1, COUNT(*), COALESCE(SUM(rating), 0)," +
    " COUNT(*) FILTER (WHERE rating = 1), COUNT(*) FILTER (WHERE rating = 2), COUNT(*) FILTER (WHERE rating = 3)," +
    " COUNT(*) FILTER (WHERE rating = 4), COUNT(*) FILTER (WHERE rating = 5)," +
    " COUNT(*) FILTER (WHERE fit = 'SMALL'), COUNT(*) FILTER (WHERE fit = 'TRUE'), COUNT(*) FILTER (WHERE fit = 'LARGE')" +
    " FROM reviews WHERE product_id = $1 AND status = 'APPROVED'" +
    " ON CONFLICT (product_id) DO UPDATE SET" +
    " review_count = EXCLUDED.review_count, rating_sum = EXCLUDED.rating_sum," +
    " star_1 = EXCLUDED.star_1, star_2 = EXCLUDED.star_2, star_3 = EXCLUDED.star_3," +
    " star_4 = EXCLUDED.star_4, star_5 = EXCLUDED.star_5," +
    " fit_small = EXCLUDED.fit_small, fit_true = EXCLUDED.fit_true, fit_large = EXCLUDED.fit_large",
    [productId]
  );
}