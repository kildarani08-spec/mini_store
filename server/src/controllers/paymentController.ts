import { Request, Response } from "express";
import { createPaymentSchema, verifyPaymentSchema } from "../validators/paymentSchemas";
import * as paymentService from "../services/paymentService";
import { verifyCheckoutSignature, verifyWebhookSignature } from "../lib/razorpay";
import { redisSetIfNotExists, redisDelete } from "../lib/redis";

const EVENT_DEDUP_SECONDS = 7 * 24 * 60 * 60;   // remember processed events for 7 days

// POST /payments/create
export async function createPayment(req: Request, res: Response) {
  const body = createPaymentSchema.safeParse(req.body);
  if (body.success === false) {
    res.status(400).json({ message: "Invalid body", errors: body.error.issues });
    return;
  }

  let userId = null;
  if (res.locals.userId !== undefined) {
    userId = res.locals.userId;
  }
  let guestEmail = null;
  if (body.data.email !== undefined) {
    guestEmail = body.data.email.toLowerCase();
  }

  try {
    const result = await paymentService.createPayment(body.data.orderNumber, userId, guestEmail);
    if (result.ok === false) {
      res.status(result.status).json({ message: result.message });
      return;
    }
    res.json(result.data);
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
}

// POST /payments/verify  (Seal 1 — from the browser)
export async function verifyPayment(req: Request, res: Response) {
  const body = verifyPaymentSchema.safeParse(req.body);
  if (body.success === false) {
    res.status(400).json({ message: "Invalid body" });
    return;
  }
  const data = body.data;

  const valid = verifyCheckoutSignature(data.razorpay_order_id, data.razorpay_payment_id, data.razorpay_signature);
  if (valid === false) {
    res.status(400).json({ message: "Payment verification failed" });
    return;
  }

  try {
    const result = await paymentService.markOrderPaid(data.razorpay_order_id, data.razorpay_payment_id, null);
    if (result.ok === false) {
      res.status(404).json({ message: result.message });
      return;
    }
    res.json({ message: "Payment successful", orderNumber: result.orderNumber });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
}

// POST /payments/webhook  (Seal 2 — from Razorpay's server)
export async function handleWebhook(req: Request, res: Response) {
  const rawBody = (req as any).rawBody;
  const signature = req.headers["x-razorpay-signature"];

  // 1. Check Seal 2
  if (rawBody === undefined || typeof signature !== "string") {
    res.status(400).json({ message: "Missing signature" });
    return;
  }
  if (verifyWebhookSignature(rawBody, signature) === false) {
    console.warn("Webhook with INVALID signature rejected");
    res.status(400).json({ message: "Invalid signature" });
    return;
  }

  // 2. Dedup: has this exact event been processed before?
  const eventId = req.headers["x-razorpay-event-id"];
  let dedupKey = null;
  if (typeof eventId === "string") {
    dedupKey = "rzp:event:" + eventId;
    const isNew = await redisSetIfNotExists(dedupKey, EVENT_DEDUP_SECONDS);
    if (isNew === false) {
      console.log("Duplicate webhook ignored: " + eventId);
      res.json({ message: "Duplicate ignored" });
      return;
    }
  }

  // 3. Handle the event
  try {
    const event = req.body.event;
    const entity = req.body.payload.payment.entity;

    if (event === "payment.captured") {
      await paymentService.markOrderPaid(entity.order_id, entity.id, entity.method);
      console.log("Webhook: payment captured for " + entity.order_id);
    } else if (event === "payment.failed") {
      await paymentService.markPaymentFailed(entity.order_id, entity.error_description);
    }

    res.json({ message: "OK" });
  } catch (error) {
    console.log(error);
    // Processing failed → forget the event, so Razorpay's retry gets processed
    if (dedupKey !== null) {
      await redisDelete(dedupKey);
    }
    res.status(500).json({ message: "Something went wrong" });
  }
}