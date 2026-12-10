import { z } from "zod";

const SAFE_NAME = /^[a-z_][a-z0-9_]*$/;

function notEmpty(data: object) {
  return Object.keys(data).length > 0;
}

export const idParamSchema = z.coerce.number().int().positive();

export const updateProductSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  price: z.number().positive().optional(),
  description: z.string().optional(),
  image_url: z.string().url().optional()
}).refine(notEmpty, { message: "Send at least one field" });

export const pageSizeSchema = z.object({
  value: z.number().int().min(1).max(48)
});

export const updateMenuItemSchema = z.object({
  label: z.string().min(1).max(100).optional(),
  is_active: z.boolean().optional(),
  sort_order: z.number().int().min(1).optional()
}).refine(notEmpty, { message: "Send at least one field" });

export const createFilterSchema = z.object({
  filter_key: z.string().regex(SAFE_NAME),
  label: z.string().min(1).max(100),
  filter_type: z.enum(["variant", "attribute"]),
  source: z.string().regex(SAFE_NAME),
  sort_order: z.number().int().min(1).default(1)
});

export const createSortSchema = z.object({
  sort_key: z.string().regex(SAFE_NAME),
  label: z.string().min(1).max(100),
  strategy: z.string(),
  sort_order: z.number().int().min(1).default(1)
});
// ---------- Admin orders ----------
const ORDER_STATUSES = ["PENDING", "PAID", "SHIPPED", "DELIVERED", "CANCELLED", "REFUNDED"] as const;

// "MS-5AQ3JX37"
export const adminOrderNumberSchema = z.string().regex(/^MS-[A-Z0-9]{8}$/);

// GET /admin/orders?status=PAID&needsRefund=true&cursor=...&limit=20
export const adminListOrdersSchema = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  needsRefund: z.enum(["true", "false"]).optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});

// POST /admin/orders/:orderNumber/ship
export const shipOrderSchema = z.object({
  carrier: z.string().trim().min(2).max(50),
  trackingNumber: z.string().trim().min(3).max(100),
  note: z.string().trim().max(500).optional()
});

// POST /admin/orders/:orderNumber/deliver | cancel | refund
export const orderNoteSchema = z.object({
  note: z.string().trim().max(500).optional()
});