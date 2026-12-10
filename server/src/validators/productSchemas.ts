import { z } from "zod";

// sort, limit and filters are checked against the DB config in the controller
export const listProductsSchema = z.object({
  category: z.coerce.number().int().positive().optional(),
  minPrice: z.coerce.number().nonnegative().optional(),
  maxPrice: z.coerce.number().nonnegative().optional(),
  sort: z.string().optional(),
  limit: z.coerce.number().int().positive().optional(),
  cursor: z.string().optional()
});

export const cursorSchema = z.object({
  id: z.number().int().positive(),
  price: z.string()
});
export const productIdSchema = z.coerce.number().int().positive();