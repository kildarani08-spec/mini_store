import Razorpay from "razorpay";
import crypto from "crypto";

let instance: any = null;

export function getRazorpay() {
  if (instance !== null) {
    return instance;
  }
  instance = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID as string,
    key_secret: process.env.RAZORPAY_KEY_SECRET as string
  });
  return instance;
}

function makeSeal(message: string | Buffer, secret: string) {
  return crypto.createHmac("sha256", secret).update(message).digest("hex");
}

// Compares two seals safely (same time for any input, so attackers can't guess letter by letter)
function sealsMatch(expected: string, received: string) {
  const bufferA = Buffer.from(expected);
  const bufferB = Buffer.from(received);
  if (bufferA.length !== bufferB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufferA, bufferB);
}

// Seal 1: from the browser → order_id + "|" + payment_id, with the KEY SECRET
export function verifyCheckoutSignature(razorpayOrderId: string, razorpayPaymentId: string, signature: string) {
  const expected = makeSeal(razorpayOrderId + "|" + razorpayPaymentId, process.env.RAZORPAY_KEY_SECRET as string);
  return sealsMatch(expected, signature);
}

// Seal 2: from Razorpay's server → the RAW body, with the WEBHOOK SECRET
export function verifyWebhookSignature(rawBody: Buffer, signature: string) {
  const expected = makeSeal(rawBody, process.env.RAZORPAY_WEBHOOK_SECRET as string);
  return sealsMatch(expected, signature);
}