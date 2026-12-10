import pool from "../db";
import { cacheGet, cacheSet, redisDelete } from "../lib/redis";
import { readNumberEnv } from "../lib/env";

const SUMMARY_TTL = readNumberEnv("REVIEW_SUMMARY_CACHE_TTL", 600);

function summaryKey(productId: number) {
  return "review_summary:" + productId;
}

// ---------- Create (logged-in user) ----------
export async function createReview(userId: number, productId: number, data: any) {
  const productResult = await pool.query("SELECT id FROM products WHERE id = $1", [productId]);
  if (productResult.rows.length === 0) {
    return { ok: false, status: 404, message: "Product not found" };
  }

  // Verified Purchaser = bought this product in a paid order
  const boughtResult = await pool.query(
    "SELECT 1 FROM orders o" +
    " JOIN order_items oi ON oi.order_id = o.id" +
    " JOIN product_variants v ON v.id = oi.variant_id" +
    " WHERE o.user_id = $1 AND v.product_id = $2" +
    " AND o.status IN ('PAID', 'SHIPPED', 'DELIVERED') LIMIT 1",
    [userId, productId]
  );

  let fit = null;
  if (data.fit !== undefined) {
    fit = data.fit;
  }

  try {
    const result = await pool.query(
      "INSERT INTO reviews (product_id, user_id, rating, title, comment, fit, verified_purchase)" +
      " VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id",
      [productId, userId, data.rating, data.title, data.comment, fit, boughtResult.rows.length > 0]
    );
    return { ok: true, status: 201, message: "Thanks! Your review will appear after approval.", reviewId: result.rows[0].id };
  } catch (error: any) {
    if (error.code === "23505") {
      return { ok: false, status: 409, message: "You have already reviewed this product" };
    }
    throw error;
  }
}

// ---------- List approved reviews (public) ----------
const SORTS: Record<string, string> = {
  newest: "r.created_at DESC",
  helpful: "r.helpful_count DESC, r.created_at DESC",
  rating_high: "r.rating DESC, r.created_at DESC",
  rating_low: "r.rating ASC, r.created_at DESC"
};

export async function listReviews(productId: number, sort: string, rating: number | undefined, page: number, limit: number) {
  const params: any[] = [productId];
  let ratingSql = "";
  if (rating !== undefined) {
    params.push(rating);
    ratingSql = " AND r.rating = $" + params.length;
  }
  const where = " WHERE r.product_id = $1 AND r.status = 'APPROVED'" + ratingSql;

  const listParams = params.slice();
  listParams.push(limit);
  const limitIndex = listParams.length;
  listParams.push((page - 1) * limit);
  const offsetIndex = listParams.length;

  const results = await Promise.all([
    pool.query(
      "SELECT r.id, u.name, r.rating, r.title, r.comment, r.fit, r.verified_purchase, r.helpful_count, r.created_at" +
      " FROM reviews r JOIN users u ON u.id = r.user_id" +
      where +
      " ORDER BY " + SORTS[sort] +
      " LIMIT $" + limitIndex + " OFFSET $" + offsetIndex,
      listParams
    ),
    pool.query("SELECT COUNT(*) FROM reviews r" + where, params)
  ]);

  const rows = results[0].rows;
  const total = Number(results[1].rows[0].count);

  const reviews = [];
  for (let i = 0; i < rows.length; i++) {
    reviews.push({
      id: rows[i].id,
      name: rows[i].name,
      rating: rows[i].rating,
      title: rows[i].title,
      comment: rows[i].comment,
      fit: rows[i].fit,
      verifiedPurchase: rows[i].verified_purchase,
      helpfulCount: rows[i].helpful_count,
      date: rows[i].created_at
    });
  }

  return { reviews: reviews, page: page, totalPages: Math.ceil(total / limit), total: total };
}

// ---------- Rating summary (public, cached in Redis) ----------
export async function getSummary(productId: number) {
  const cached = await cacheGet(summaryKey(productId));
  if (cached !== null) {
    return JSON.parse(cached);
  }

  const result = await pool.query("SELECT * FROM review_summaries WHERE product_id = $1", [productId]);

  let summary = null;
  if (result.rows.length === 0 || result.rows[0].review_count === 0) {
    summary = { average: null, count: 0, stars: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, fit: null };
  } else {
    const row = result.rows[0];

    let fit = null;
    const fitTotal = row.fit_small + row.fit_true + row.fit_large;
    if (fitTotal > 0) {
      let verdict = "TRUE";
      let votes = row.fit_true;
      if (row.fit_small > votes) {
        verdict = "SMALL";
        votes = row.fit_small;
      }
      if (row.fit_large > votes) {
        verdict = "LARGE";
        votes = row.fit_large;
      }
      fit = { verdict: verdict, percent: Math.round((votes / fitTotal) * 100), votes: fitTotal };
    }

    summary = {
      average: Math.round((row.rating_sum / row.review_count) * 10) / 10,
      count: row.review_count,
      stars: { 1: row.star_1, 2: row.star_2, 3: row.star_3, 4: row.star_4, 5: row.star_5 },
      fit: fit
    };
  }

  await cacheSet(summaryKey(productId), JSON.stringify(summary), SUMMARY_TTL);
  return summary;
}

// ---------- Helpful vote (logged-in, once per review) ----------
export async function voteHelpful(userId: number, reviewId: number) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const reviewResult = await client.query(
      "SELECT user_id FROM reviews WHERE id = $1 AND status = 'APPROVED'",
      [reviewId]
    );
    if (reviewResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return { ok: false, status: 404, message: "Review not found" };
    }
    if (reviewResult.rows[0].user_id === userId) {
      await client.query("ROLLBACK");
      return { ok: false, status: 400, message: "You can't vote on your own review" };
    }

    await client.query("INSERT INTO review_votes (review_id, user_id) VALUES ($1, $2)", [reviewId, userId]);
    await client.query("UPDATE reviews SET helpful_count = helpful_count + 1 WHERE id = $1", [reviewId]);

    await client.query("COMMIT");
    return { ok: true, status: 200, message: "Thanks for your feedback" };
  } catch (error: any) {
    await client.query("ROLLBACK");
    if (error.code === "23505") {
      return { ok: false, status: 409, message: "You already found this review helpful" };
    }
    throw error;
  } finally {
    client.release();
  }
}

// ---------- Admin: moderation queue ----------
export async function listForModeration(status: string, page: number) {
  const limit = 20;
  const result = await pool.query(
    "SELECT r.id, r.product_id, p.name AS product_name, u.name AS user_name, u.email," +
    " r.rating, r.title, r.comment, r.fit, r.verified_purchase, r.status, r.created_at" +
    " FROM reviews r" +
    " JOIN users u ON u.id = r.user_id" +
    " JOIN products p ON p.id = r.product_id" +
    " WHERE r.status = $1" +
    " ORDER BY r.created_at ASC" +
    " LIMIT $2 OFFSET $3",
    [status, limit, (page - 1) * limit]
  );
  return { reviews: result.rows, page: page };
}

// +1 or -1 on the summary for one review (inside the moderation transaction)
async function changeSummary(client: any, review: any, direction: number) {
  const stars = [0, 0, 0, 0, 0];
  stars[review.rating - 1] = direction;

  let fitSmall = 0;
  let fitTrue = 0;
  let fitLarge = 0;
  if (review.fit === "SMALL") {
    fitSmall = direction;
  } else if (review.fit === "TRUE") {
    fitTrue = direction;
  } else if (review.fit === "LARGE") {
    fitLarge = direction;
  }

  await client.query(
    "INSERT INTO review_summaries (product_id, review_count, rating_sum, star_1, star_2, star_3, star_4, star_5," +
    " fit_small, fit_true, fit_large)" +
    " VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)" +
    " ON CONFLICT (product_id) DO UPDATE SET" +
    " review_count = review_summaries.review_count + EXCLUDED.review_count," +
    " rating_sum = review_summaries.rating_sum + EXCLUDED.rating_sum," +
    " star_1 = review_summaries.star_1 + EXCLUDED.star_1," +
    " star_2 = review_summaries.star_2 + EXCLUDED.star_2," +
    " star_3 = review_summaries.star_3 + EXCLUDED.star_3," +
    " star_4 = review_summaries.star_4 + EXCLUDED.star_4," +
    " star_5 = review_summaries.star_5 + EXCLUDED.star_5," +
    " fit_small = review_summaries.fit_small + EXCLUDED.fit_small," +
    " fit_true = review_summaries.fit_true + EXCLUDED.fit_true," +
    " fit_large = review_summaries.fit_large + EXCLUDED.fit_large",
    [
      review.product_id, direction, review.rating * direction,
      stars[0], stars[1], stars[2], stars[3], stars[4],
      fitSmall, fitTrue, fitLarge
    ]
  );
}

// ---------- Admin: approve / reject ----------
export async function moderateReview(reviewId: number, action: "APPROVE" | "REJECT") {
  const client = await pool.connect();
  let productId = 0;

  try {
    await client.query("BEGIN");

    const result = await client.query(
      "SELECT id, product_id, rating, fit, status FROM reviews WHERE id = $1 FOR UPDATE",
      [reviewId]
    );
    if (result.rows.length === 0) {
      await client.query("ROLLBACK");
      return { ok: false, status: 404, message: "Review not found" };
    }
    const review = result.rows[0];
    productId = review.product_id;

    if (action === "APPROVE") {
      if (review.status !== "PENDING") {
        await client.query("ROLLBACK");
        return { ok: false, status: 409, message: "Only pending reviews can be approved" };
      }
      await client.query("UPDATE reviews SET status = 'APPROVED', updated_at = NOW() WHERE id = $1", [reviewId]);
      await changeSummary(client, review, 1);
    } else {
      if (review.status === "REJECTED") {
        await client.query("ROLLBACK");
        return { ok: false, status: 409, message: "Review is already rejected" };
      }
      await client.query("UPDATE reviews SET status = 'REJECTED', updated_at = NOW() WHERE id = $1", [reviewId]);
      if (review.status === "APPROVED") {
        await changeSummary(client, review, -1);
      }
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  await redisDelete(summaryKey(productId));
  if (action === "APPROVE") {
    return { ok: true, status: 200, message: "Review approved" };
  }
  return { ok: true, status: 200, message: "Review rejected" };
}