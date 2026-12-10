import express from "express";
import requireAuth from "../middleware/auth";
import * as reviewController from "../controllers/reviewController";

const router = express.Router();

// Public
router.get("/products/:id/reviews", reviewController.listReviews);
router.get("/products/:id/reviews/summary", reviewController.getSummary);

// Logged-in
router.post("/products/:id/reviews", requireAuth, reviewController.createReview);
router.post("/reviews/:reviewId/helpful", requireAuth, reviewController.voteHelpful);

export default router;