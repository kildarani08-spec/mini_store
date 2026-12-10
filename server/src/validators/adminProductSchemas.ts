import { z } from "zod";

export const productIdSchema = z.coerce.number().int().positive();

// GET /admin/products?search=shoe&categoryId=2&status=active&page=1
export const listProductsSchema = z.object({
  search: z.string().trim().max(100).optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  status: z.enum(["active", "hidden"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});

export const createProductSchema = z.object({
  name: z.string().trim().min(2).max(100),
  categoryId: z.number().int().positive(),
  price: z.number().positive().max(1000000),
  description: z.string().trim().max(5000).optional(),
  isActive: z.boolean().default(false)          // new products start Hidden
});

export const updateProductSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  categoryId: z.number().int().positive().optional(),
  price: z.number().positive().max(1000000).optional(),
  description: z.string().trim().max(5000).optional(),
  isActive: z.boolean().optional()
}).refine(function (data) {
  return Object.keys(data).length > 0;
}, { message: "Send at least one field" });

export const createVariantSchema = z.object({
  color: z.string().trim().min(1).max(30),
  size: z.string().trim().min(1).max(10),
  sku: z.string().trim().regex(/^[A-Za-z0-9-]{3,50}$/, "SKU: 3–50 letters, numbers or dashes"),
  stock: z.number().int().min(0).max(100000)
});

export const updateVariantSchema = z.object({
  sku: z.string().trim().regex(/^[A-Za-z0-9-]{3,50}$/, "SKU: 3–50 letters, numbers or dashes").optional(),
  stock: z.number().int().min(0).max(100000).optional()
}).refine(function (data) {
  return Object.keys(data).length > 0;
}, { message: "Send at least one field" });