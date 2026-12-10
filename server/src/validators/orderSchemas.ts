import { z } from "zod";

const PHONE = /^[0-9]{10}$/;
const PINCODE = /^[0-9]{6}$/;

export const shippingAddressSchema = z.object({
  name: z.string().trim().min(1).max(100),
  phone: z.string().regex(PHONE),
  line1: z.string().trim().min(1).max(200),
  line2: z.string().trim().max(200).optional(),
  city: z.string().trim().min(1).max(50),
  state: z.string().trim().min(1).max(50),
  pincode: z.string().regex(PINCODE)
});

export const placeOrderSchema = z.object({
  addressId: z.number().int().positive().optional(),
  shippingAddress: shippingAddressSchema.optional(),
  guestEmail: z.string().email().optional(),
  guestPhone: z.string().regex(PHONE).optional(),
  promoCode: z.string().min(1).max(30).optional()
});

export const idempotencyKeySchema = z.string().regex(/^[A-Za-z0-9-]{10,100}$/);

export const orderNumberSchema = z.string().regex(/^MS-[A-Z0-9]{8}$/);

export const trackOrderSchema = z.object({
  orderNumber: orderNumberSchema,
  email: z.string().email()
});

export const listOrdersQuerySchema = z.object({
  cursor: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(10)
});