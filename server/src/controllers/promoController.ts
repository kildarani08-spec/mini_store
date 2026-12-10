
import { Request, Response } from "express";
import pool from "../db";
import { previewSchema } from "../validators/promoSchemas";
import { priceCart, loadCartLines } from "../services/promoService";
import { priceWithoutPromos } from "../services/promoEngine";
import { findCartId } from "../services/cartService";
import { readGuestToken } from "../lib/guestToken";
import { getStoreConfig, getNumberSetting } from "../services/storeConfigService";
import { withTimeout } from "../lib/withTimeout";
import { PROMO_SETTINGS } from "../config/promoConfig";
import { toPaise, toRupees } from "../lib/money";

const PROMOS_UNAVAILABLE = "Offers can't be applied right now. You can still check out at the regular price.";

function toResponse(result: any) {
  const applied = [];
  for (let i = 0; i < result.applied.length; i++) {
    applied.push({
      name: result.applied[i].name,
      code: result.applied[i].code,
      type: result.applied[i].discountType,
      amount: toRupees(result.applied[i].amountPaise)
    });
  }
  return {
    itemsSubtotal: toRupees(result.itemsSubtotalPaise),
    itemDiscount: toRupees(result.itemDiscountPaise),
    shippingFee: toRupees(result.shippingFeePaise),
    shippingDiscount: toRupees(result.shippingDiscountPaise),
    total: toRupees(result.totalPaise),
    appliedOffers: applied,
    codeApplied: result.codeApplied,
    codeMessage: result.codeMessage
  };
}

// POST /promos/preview — "what will I pay?" (auto offers + optional code)
export async function previewCart(req: Request, res: Response) {
  const body = previewSchema.safeParse(req.body);
  if (body.success === false) {
    res.status(400).json({ message: "Invalid request" });
    return;
  }

  try {
    const customer = { userId: null as number | null, guestEmail: null as string | null };
    let cartOwner = null;
    if (res.locals.userId !== undefined) {
      customer.userId = res.locals.userId;
      cartOwner = { userId: res.locals.userId, guestToken: null };
    } else {
      cartOwner = { userId: null, guestToken: readGuestToken(req) };
      if (body.data.email !== undefined) {
        customer.guestEmail = body.data.email.toLowerCase();
      }
    }

    const cartId = await findCartId(cartOwner);
    if (cartId === null) {
      res.status(400).json({ message: "Your cart is empty" });
      return;
    }

    const config = await getStoreConfig();
    const shippingFeePaise = toPaise(String(getNumberSetting(config, "shipping_fee", 0)));
    let enteredCode = null;
    if (body.data.code !== undefined) {
      enteredCode = body.data.code;
    }

    // Kill switch → regular prices
    if (config.settings["promos_enabled"] !== "true") {
      const lines = await loadCartLines(pool, cartId);
      res.json({ promosUnavailable: true, message: PROMOS_UNAVAILABLE, prices: toResponse(priceWithoutPromos(lines, shippingFeePaise)) });
      return;
    }

    // Graceful degradation: engine gets at most PROMO_TIMEOUT_MS
    try {
      const priced: any = await withTimeout(
        priceCart(pool, cartId, customer, enteredCode, shippingFeePaise, false),
        PROMO_SETTINGS.timeoutMs,
        "Promo engine"
      );
      res.json({ promosUnavailable: false, prices: toResponse(priced.result) });
    } catch (engineError: any) {
      console.warn("Promo engine unavailable: " + engineError.message);
      const lines = await loadCartLines(pool, cartId);
      res.json({ promosUnavailable: true, message: PROMOS_UNAVAILABLE, prices: toResponse(priceWithoutPromos(lines, shippingFeePaise)) });
    }
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
}   