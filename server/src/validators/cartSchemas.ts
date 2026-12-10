    import { z } from "zod";

export const addItemSchema = z.object({
  variantId: z.number().int().positive(),
  quantity: z.number().int().min(1).default(1)
});

export const updateItemSchema = z.object({
  quantity: z.number().int().min(1)
});

export const cartItemIdSchema = z.coerce.number().int().positive();