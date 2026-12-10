import { Router } from "express";
import { z } from "zod";
import { smartSearch } from "../services/searchService";

const router = Router();

const searchSchema = z.object({
  q: z.string().trim().min(2).max(100),
  limit: z.coerce.number().int().min(1).max(24).default(12)
});

// GET /search?q=something for the beach
router.get("/", async function (req, res) {
  const query = searchSchema.safeParse(req.query);
  if (query.success === false) {
    res.status(400).json({ message: "Type at least 2 letters" });
    return;
  }
  try {
    const result = await smartSearch(query.data.q, query.data.limit);
    res.json({
      query: query.data.q,
      exact: result.exact,          // false = no strong match, these are the closest items
      products: result.products
    });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Search is unavailable right now" });
  }
});

export default router;