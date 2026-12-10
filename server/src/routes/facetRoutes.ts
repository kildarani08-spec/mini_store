import express from "express";
import { buildFacets } from "../lib/facets";

const router = express.Router();

// GET /facets → filter options for the All products page
router.get("/", async function (req, res) {
  try {
    res.json(await buildFacets("TRUE", []));
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
});

export default router;