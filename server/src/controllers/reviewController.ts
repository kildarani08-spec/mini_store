import { Request, Response } from "express";
import {
  productIdParamSchema, reviewIdParamSchema, createReviewSchema,
  listReviewsSchema, adminListReviewsSchema
} from "../validators/reviewSchemas";
import * as reviewService from "../services/reviewService";
import * as adminReviewService from "../services/adminReviewService";   // ⭐

function serverError(res: Response, error: any) {
  console.log(error);
  res.status(500).json({ message: "Something went wrong" });
}

function sendResult(res: Response, result: any) {
  if (result.ok === false) {
    res.status(result.status).json({ message: result.message });
    return;
  }
  res.status(result.status).json(result);
}

// GET /products/:id/reviews
export async function listReviews(req: Request, res: Response) {
  const productId = productIdParamSchema.safeParse(req.params.id);
  const query = listReviewsSchema.safeParse(req.query);
  if (productId.success === false || query.success === false) {
    res.status(400).json({ message: "Invalid request" });
    return;
  }
  try {
    const result = await reviewService.listReviews(productId.data, query.data.sort, query.data.rating, query.data.page, query.data.limit);
    res.json(result);
  } catch (error) {
    serverError(res, error);
  }
}

// GET /products/:id/reviews/summary
export async function getSummary(req: Request, res: Response) {
  const productId = productIdParamSchema.safeParse(req.params.id);
  if (productId.success === false) {
    res.status(400).json({ message: "Invalid product id" });
    return;
  }
  try {
    res.json(await reviewService.getSummary(productId.data));
  } catch (error) {
    serverError(res, error);
  }
}

// POST /products/:id/reviews  (logged-in)
export async function createReview(req: Request, res: Response) {
  const productId = productIdParamSchema.safeParse(req.params.id);
  const body = createReviewSchema.safeParse(req.body);
  if (productId.success === false || body.success === false) {
    res.status(400).json({ message: "Rating (1–5), title and a comment of at least 10 characters are required" });
    return;
  }
  try {
    const result = await reviewService.createReview(res.locals.userId, productId.data, body.data);
    sendResult(res, result);
  } catch (error) {
    serverError(res, error);
  }
}

// POST /reviews/:reviewId/helpful  (logged-in)
export async function voteHelpful(req: Request, res: Response) {
  const reviewId = reviewIdParamSchema.safeParse(req.params.reviewId);
  if (reviewId.success === false) {
    res.status(400).json({ message: "Invalid review id" });
    return;
  }
  try {
    const result = await reviewService.voteHelpful(res.locals.userId, reviewId.data);
    sendResult(res, result);
  } catch (error) {
    serverError(res, error);
  }
}

// GET /admin/reviews?status=PENDING  (old, now replaced by adminReviewController)
export async function listForModeration(req: Request, res: Response) {
  const query = adminListReviewsSchema.safeParse(req.query);
  if (query.success === false) {
    res.status(400).json({ message: "Invalid query" });
    return;
  }
  try {
    res.json(await reviewService.listForModeration(query.data.status, query.data.page));
  } catch (error) {
    serverError(res, error);
  }
}

// POST /admin/reviews/:reviewId/approve  |  /reject
function makeModerator(action: "APPROVE" | "REJECT") {
  return async function (req: Request, res: Response) {
    const reviewId = reviewIdParamSchema.safeParse(req.params.reviewId);
    if (reviewId.success === false) {
      res.status(400).json({ message: "Invalid review id" });
      return;
    }
    try {
      const result = await reviewService.moderateReview(reviewId.data, action);
      if (result.ok !== false) {
        await adminReviewService.recalculateForReview(reviewId.data);   // ⭐ recount from real reviews
      }
      sendResult(res, result);
    } catch (error) {
      serverError(res, error);
    }
  };
}

export const approveReview = makeModerator("APPROVE");
export const rejectReview = makeModerator("REJECT");