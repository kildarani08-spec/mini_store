import { z } from "zod";

export const customerIdSchema = z.coerce.number().int().positive();

// GET /admin/customers?search=priya&sort=spent&page=1
export const listCustomersSchema = z.object({
  search: z.string().trim().max(100).optional(),
  sort: z.enum(["newest", "spent", "orders"]).default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});