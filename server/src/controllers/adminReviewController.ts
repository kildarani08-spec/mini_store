import { Request, Response } from "express";
import * as adminReviewService from "../services/adminReviewService";
import { listReviewsSchema } from "../validators/adminReviewSchemas";

export async function listReviews(req: Request, res: Response) {
  const query = listReviewsSchema.safeParse(req.query);
  if (query.success === false) {
    res.status(400).json({ message: "Invalid filters" });
    return;
  }
  try {
    res.json(await adminReviewService.listReviews(query.data));
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
}