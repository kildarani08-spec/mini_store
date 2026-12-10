import { z } from "zod";

const SAFE_CODE = /^[A-Z0-9]{3,30}$/;

export const previewSchema = z.object({
  code: z.string().min(1).max(30).optional(),
  email: z.string().email().optional()
});

export const createPromoSchema = z.object({
  name: z.string().min(1).max(100),
  triggerType: z.enum(["AUTOMATIC", "CODE"]),
  code: z.string().regex(SAFE_CODE).optional(),
  discountType: z.enum(["PERCENT", "FLAT", "FREE_SHIPPING", "MULTI_BUY"]),
  discountValue: z.number().positive().optional(),
  maxDiscount: z.number().positive().optional(),
  bundleQuantity: z.number().int().min(2).optional(),
  bundlePrice: z.number().positive().optional(),
  minOrderAmount: z.number().nonnegative().default(0),
  combinable: z.boolean().default(false),
  priority: z.number().int().min(0).max(1000).default(100),
  firstOrderOnly: z.boolean().default(false),
  loggedInOnly: z.boolean().default(false),
  startsAt: z.string().datetime().optional(),
  endsAt: z.string().datetime().optional(),
  usageLimit: z.number().int().positive().optional(),
  perCustomerLimit: z.number().int().positive().optional(),
  includeCategoryIds: z.array(z.number().int().positive()).default([]),
  excludeCategoryIds: z.array(z.number().int().positive()).default([])
}).superRefine(function (data, ctx) {
  if (data.triggerType === "CODE" && data.code === undefined) {
    ctx.addIssue({ code: "custom", message: "Code promos need a code" });
  }
  if (data.triggerType === "AUTOMATIC" && data.code !== undefined) {
    ctx.addIssue({ code: "custom", message: "Automatic promos must not have a code" });
  }
  if (data.discountType === "PERCENT" && (data.discountValue === undefined || data.discountValue > 100)) {
    ctx.addIssue({ code: "custom", message: "PERCENT needs discountValue between 1 and 100" });
  }
  if (data.discountType === "FLAT" && data.discountValue === undefined) {
    ctx.addIssue({ code: "custom", message: "FLAT needs discountValue" });
  }
  if (data.discountType === "MULTI_BUY" && (data.bundleQuantity === undefined || data.bundlePrice === undefined)) {
    ctx.addIssue({ code: "custom", message: "MULTI_BUY needs bundleQuantity and bundlePrice" });
  }
});

export const updatePromoSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  maxDiscount: z.number().positive().optional(),
  minOrderAmount: z.number().nonnegative().optional(),
  combinable: z.boolean().optional(),
  priority: z.number().int().min(0).max(1000).optional(),
  firstOrderOnly: z.boolean().optional(),
  loggedInOnly: z.boolean().optional(),
  endsAt: z.string().datetime().optional(),
  usageLimit: z.number().int().positive().optional(),
  perCustomerLimit: z.number().int().positive().optional(),
  isActive: z.boolean().optional(),
  includeCategoryIds: z.array(z.number().int().positive()).optional(),
  excludeCategoryIds: z.array(z.number().int().positive()).optional()
}).refine(function (data) {
  return Object.keys(data).length > 0;
}, { message: "Send at least one field" });

export const promoIdSchema = z.coerce.number().int().positive();

export const shippingFeeSchema = z.object({
  value: z.number().min(0).max(10000)
});