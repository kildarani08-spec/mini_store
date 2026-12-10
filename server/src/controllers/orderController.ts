import { Request, Response } from "express";
import {
  placeOrderSchema,
  idempotencyKeySchema,
  orderNumberSchema,
  trackOrderSchema,
  listOrdersQuerySchema
} from "../validators/orderSchemas";
import * as orderService from "../services/orderService";
import { findCartId } from "../services/cartService";
import { readGuestToken } from "../lib/guestToken";
import { addOrderExpiryJob } from "../lib/queue";
import { ORDER_SETTINGS } from "../config/orderConfig";
import { redisIncrWithTTL } from "../lib/redis";
import { getStoreConfig, getNumberSetting } from "../services/storeConfigService";
import { toPaise } from "../lib/money";
import { lookupPincode } from "../lib/pincodeLookup";

const TRACK_MAX_PER_IP = 30;
const TRACK_WINDOW_SECONDS = 15 * 60;

// ---------- POST /orders  (place order — user or guest) ----------
export async function placeOrder(req: Request, res: Response) {
  // 1. Idempotency-Key header (created by the frontend once per checkout)
  const keyCheck = idempotencyKeySchema.safeParse(req.header("Idempotency-Key"));
  if (keyCheck.success === false) {
    res.status(400).json({ message: "Missing or invalid Idempotency-Key header" });
    return;
  }

  // 2. Body check
  const body = placeOrderSchema.safeParse(req.body);
  if (body.success === false) {
    res.status(400).json({ message: "Invalid order details", errors: body.error.issues });
    return;
  }
  const data = body.data;

  try {
    // 3. Who is ordering + which address
    let userId: number | null = null;
    let guestEmail: string | null = null;
    let guestPhone: string | null = null;
    let address: any = null;
    let cartOwner = null;

    if (res.locals.userId !== undefined) {
      userId = res.locals.userId;
      cartOwner = { userId: userId, guestToken: null };

      if (data.addressId !== undefined) {
        address = await orderService.getUserAddress(res.locals.userId, data.addressId);
        if (address === null) {
          res.status(404).json({ message: "Address not found" });
          return;
        }
      } else if (data.shippingAddress !== undefined) {
        address = data.shippingAddress;
      } else {
        res.status(400).json({ message: "Choose a saved address or enter a shipping address" });
        return;
      }
    } else {
      const guestToken = readGuestToken(req);
      if (guestToken === null) {
        res.status(400).json({ message: "Your cart is empty" });
        return;
      }
      if (data.guestEmail === undefined || data.guestPhone === undefined || data.shippingAddress === undefined) {
        res.status(400).json({ message: "Email, phone and shipping address are required" });
        return;
      }
      guestEmail = data.guestEmail.toLowerCase();
      guestPhone = data.guestPhone;
      address = data.shippingAddress;
      cartOwner = { userId: null, guestToken: guestToken };
    }

    // 4. The pincode must exist, be deliverable, and match the state (full pincode list)
    const pincodeInfo = await lookupPincode(String(address.pincode));
    if (pincodeInfo.found === false) {
      res.status(400).json({ message: "Pincode " + address.pincode + " was not found. Please check it." });
      return;
    }
    if (pincodeInfo.found === true) {
      if (pincodeInfo.deliverable === false) {
        res.status(400).json({ message: "Pincode " + address.pincode + " is not deliverable yet." });
        return;
      }
      if (String(pincodeInfo.state).toLowerCase() !== String(address.state).trim().toLowerCase()) {
        res.status(400).json({ message: "Pincode " + address.pincode + " is in " + pincodeInfo.state + ". Please check your address." });
        return;
      }
    }

    // 5. Find the cart
    const cartId = await findCartId(cartOwner);
    if (cartId === null) {
      res.status(400).json({ message: "Your cart is empty" });
      return;
    }

    // 6. Admin settings: shipping fee + promo kill switch
    const config = await getStoreConfig();
    const shippingFeePaise = toPaise(String(getNumberSetting(config, "shipping_fee", 0)));
    const promosEnabled = config.settings["promos_enabled"] === "true";
    let promoCode = null;
    if (data.promoCode !== undefined) {
      promoCode = data.promoCode;
    }

    // 7. Place the order
    const result: any = await orderService.placeOrder({
      userId: userId,
      guestEmail: guestEmail,
      guestPhone: guestPhone,
      cartId: cartId,
      address: address,
      idempotencyKey: keyCheck.data,
      expiryMinutes: ORDER_SETTINGS.expiryMinutes,
      promoCode: promoCode,
      promosEnabled: promosEnabled,
      shippingFeePaise: shippingFeePaise
    });

    if (result.ok === false) {
      res.status(result.status).json({ message: result.message, problems: result.problems });
      return;
    }

    // 8. Replay (same key again) → same order, no new expiry job
    if (result.replay === true) {
      res.status(200).json({ message: "Order already created", order: result.order });
      return;
    }

    // 9. New order → cancel it automatically if unpaid after X minutes
    await addOrderExpiryJob(result.order.orderId, ORDER_SETTINGS.expiryMinutes);

    res.status(201).json({
      message: "Order created. Please complete payment.",
      order: result.order,
      pricing: result.pricing,
      promoWarning: result.promoWarning
    });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
}

// ---------- GET /orders  (My Orders — logged-in only) ----------
export async function getMyOrders(req: Request, res: Response) {
  if (res.locals.userId === undefined) {
    res.status(401).json({ message: "Please log in to see your orders" });
    return;
  }
  const query = listOrdersQuerySchema.safeParse(req.query);
  if (query.success === false) {
    res.status(400).json({ message: "Invalid query" });
    return;
  }

  try {
    const result = await orderService.listUserOrders(res.locals.userId, query.data.cursor, query.data.limit);
    res.json(result);
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
}

// ---------- GET /orders/:orderNumber  (logged-in owner — also used for polling) ----------
export async function getOrderDetail(req: Request, res: Response) {
  if (res.locals.userId === undefined) {
    res.status(401).json({ message: "Please log in, or track your order with your email" });
    return;
  }
  const orderNumber = orderNumberSchema.safeParse(req.params.orderNumber);
  if (orderNumber.success === false) {
    res.status(400).json({ message: "Invalid order number" });
    return;
  }

  try {
    const order = await orderService.getOrderForUser(orderNumber.data, res.locals.userId);
    if (order === null) {
      res.status(404).json({ message: "Order not found" });
      return;
    }
    res.json(order);
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
}

// ---------- POST /orders/track  (guests: order number + email) ----------
export async function trackOrder(req: Request, res: Response) {
  // Rate limit per IP, so nobody can guess thousands of order numbers
  const count = await redisIncrWithTTL("track:ip:" + req.ip, TRACK_WINDOW_SECONDS);
  if (count !== null && count > TRACK_MAX_PER_IP) {
    res.status(429).json({ message: "Too many attempts. Please try again later." });
    return;
  }

  const body = trackOrderSchema.safeParse(req.body);
  if (body.success === false) {
    res.status(400).json({ message: "Enter a valid order number and email" });
    return;
  }

  try {
    const order = await orderService.getOrderForGuest(body.data.orderNumber, body.data.email.toLowerCase());
    if (order === null) {
      res.status(404).json({ message: "No order found with that order number and email" });
      return;
    }
    res.json(order);
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
}