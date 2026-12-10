import express from "express";
import pool from "../db";

const router = express.Router();

const PLACEMENTS = ["TOP_STRIP", "HERO"];

// GET /banners/active?placement=HERO   (default TOP_STRIP)
router.get("/active", async function (req, res) {
  let placement = "TOP_STRIP";
  if (typeof req.query.placement === "string" && PLACEMENTS.indexOf(req.query.placement) !== -1) {
    placement = req.query.placement;
  }

  try {
    const result = await pool.query(
      "SELECT b.id, b.highlight, b.title, b.message, b.link_label, b.link_url, b.image_path," +
      " b.show_countdown, b.ends_at" +
      " FROM site_banners b" +
      " WHERE b.is_active = TRUE AND b.placement = $1" +
      " AND b.starts_at <= NOW() AND (b.ends_at IS NULL OR b.ends_at > NOW())" +
      " AND (b.promotion_id IS NULL OR EXISTS (" +
      "   SELECT 1 FROM promotions p WHERE p.id = b.promotion_id AND p.is_active = TRUE" +
      "   AND (p.ends_at IS NULL OR p.ends_at > NOW())))" +
      " ORDER BY b.priority DESC LIMIT 4",
      [placement]
    );
    res.json({ banners: result.rows });
  } catch (error) {
    console.log(error);
    res.json({ banners: [] });
  }
});

export default router;  