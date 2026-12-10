import { z } from "zod";

const PHONE = /^[0-9]{10}$/;
const PINCODE = /^[0-9]{6}$/;

export const createAddressSchema = z.object({
  name: z.string().min(1).max(100),
  phone: z.string().regex(PHONE),
  line1: z.string().min(1).max(200),
  line2: z.string().max(200).optional(),
  city: z.string().min(1).max(50),
  state: z.string().min(1).max(50),
  pincode: z.string().regex(PINCODE),
  isDefault: z.boolean().default(false)
});

export const updateAddressSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  phone: z.string().regex(PHONE).optional(),
  line1: z.string().min(1).max(200).optional(),
  line2: z.string().max(200).optional(),
  city: z.string().min(1).max(50).optional(),
  state: z.string().min(1).max(50).optional(),
  pincode: z.string().regex(PINCODE).optional()
}).refine(function (data) {
  return Object.keys(data).length > 0;
}, { message: "Send at least one field" });

export const addressIdSchema = z.coerce.number().int().positive();