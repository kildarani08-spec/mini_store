import express from "express";
import pool from "../db";

const router = express.Router();

// GET /categories
router.get("/", async function (req, res) {
  try {
    const result = await pool.query("SELECT id, name, parent_id FROM categories ORDER BY id");
    res.json({ categories: result.rows });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
});

export default router;