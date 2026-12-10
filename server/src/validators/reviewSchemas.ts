import { z } from "zod";

export const productIdParamSchema = z.coerce.number().int().positive();
export const reviewIdParamSchema = z.coerce.number().int().positive();

export const createReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().min(1).max(100),
  comment: z.string().trim().min(10).max(2000),
  fit: z.enum(["SMALL", "TRUE", "LARGE"]).optional()
});

export const listReviewsSchema = z.object({
  sort: z.enum(["newest", "helpful", "rating_high", "rating_low"]).default("newest"),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  page: z.coerce.number().int().min(1).max(50).default(1),
  limit: z.coerce.number().int().min(1).max(20).default(10)
});

export const adminListReviewsSchema = z.object({
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]).default("PENDING"),
  page: z.coerce.number().int().min(1).default(1)
});