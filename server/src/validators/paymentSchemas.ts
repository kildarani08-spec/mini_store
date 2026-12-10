import { z } from "zod";

export const createPaymentSchema = z.object({
  orderNumber: z.string().regex(/^MS-[A-Z0-9]{8}$/),
  email: z.string().email().optional()      // guests prove the order is theirs with their email
});

export const verifyPaymentSchema = z.object({
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1)
});