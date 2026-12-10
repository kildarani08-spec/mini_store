import pool from "../db";
import { HERO_IMAGE_URL_PREFIX, deleteHeroImageFile } from "../lib/upload";

function fail(status: number, message: string) {
  return { ok: false, status: status, message: message };
}

// Same "is the linked promo live?" rule as the shop's banner route
const PROMO_LIVE_SQL =
  "(b.promotion_id IS NULL OR (p.is_active = TRUE AND p.starts_at <= NOW()" +
  " AND (p.ends_at IS NULL OR p.ends_at > NOW())" +
  " AND (p.usage_limit IS NULL OR p.used_count < p.usage_limit)))";

export async function listBanners() {
  const result = await pool.query(
    "SELECT b.*, p.name AS promotion_name, " + PROMO_LIVE_SQL + " AS promo_live" +
    " FROM site_banners b LEFT JOIN promotions p ON p.id = b.promotion_id" +
    " ORDER BY b.placement DESC, b.priority DESC, b.id"
  );
  return result.rows;
}

export async function getBanner(id: number) {
  const result = await pool.query(
    "SELECT b.*, p.name AS promotion_name, " + PROMO_LIVE_SQL + " AS promo_live" +
    " FROM site_banners b LEFT JOIN promotions p ON p.id = b.promotion_id WHERE b.id = $1",
    [id]
  );
  if (result.rows.length === 0) {
    return null;
  }
  return result.rows[0];
}

// "" → null (empty text boxes clear the field)
function emptyToNull(value: any) {
  if (value === "") {
    return null;
  }
  return value;
}

export async function createBanner(data: any) {
  try {
    const result = await pool.query(
      "INSERT INTO site_banners (placement, highlight, title, message, link_label, link_url," +
      " show_countdown, promotion_id, priority, starts_at, ends_at, is_active)" +
      " VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10, NOW()), $11, $12) RETURNING id",
      [
        data.placement,
        emptyToNull(data.highlight),
        emptyToNull(data.title),
        data.message,
        emptyToNull(data.linkLabel),
        emptyToNull(data.linkUrl),
        data.showCountdown,
        data.promotionId,
        data.priority,
        data.startsAt,
        data.endsAt,
        data.isActive
      ]
    );
    return { ok: true, id: result.rows[0].id };
  } catch (error: any) {
    if (error.code === "23503") {
      return fail(400, "Linked promo not found");
    }
    throw error;
  }
}

// camelCase field → DB column
const COLUMNS: Record<string, string> = {
  placement: "placement",
  highlight: "highlight",
  title: "title",
  message: "message",
  linkLabel: "link_label",
  linkUrl: "link_url",
  showCountdown: "show_countdown",
  promotionId: "promotion_id",
  priority: "priority",
  startsAt: "starts_at",
  endsAt: "ends_at",
  isActive: "is_active"
};

export async function updateBanner(id: number, data: any) {
  const sets: string[] = [];
  const params: any[] = [];
  const keys = Object.keys(data);
  for (let i = 0; i < keys.length; i++) {
    const column = COLUMNS[keys[i]];
    if (column !== undefined) {
      params.push(emptyToNull(data[keys[i]]));
      sets.push(column + " = $" + params.length);
    }
  }
  if (sets.length === 0) {
    return fail(400, "Nothing to update");
  }
  params.push(id);
  try {
    const result = await pool.query(
      "UPDATE site_banners SET " + sets.join(", ") + " WHERE id = $" + params.length + " RETURNING id",
      params
    );
    if (result.rows.length === 0) {
      return fail(404, "Banner not found");
    }
    return { ok: true };
  } catch (error: any) {
    if (error.code === "23503") {
      return fail(400, "Linked promo not found");
    }
    throw error;
  }
}

export async function deleteBanner(id: number) {
  const result = await pool.query("DELETE FROM site_banners WHERE id = $1 RETURNING image_path", [id]);
  if (result.rows.length === 0) {
    return fail(404, "Banner not found");
  }
  deleteHeroImageFile(result.rows[0].image_path);
  return { ok: true };
}

// New photo → save path, delete the old file
export async function setBannerImage(id: number, fileName: string) {
  const newPath = HERO_IMAGE_URL_PREFIX + fileName;
  const old = await pool.query("SELECT image_path FROM site_banners WHERE id = $1", [id]);
  if (old.rows.length === 0) {
    deleteHeroImageFile(newPath);
    return fail(404, "Banner not found");
  }
  await pool.query("UPDATE site_banners SET image_path = $1 WHERE id = $2", [newPath, id]);
  if (old.rows[0].image_path !== newPath) {
    deleteHeroImageFile(old.rows[0].image_path);
  }
  return { ok: true, path: newPath };
}