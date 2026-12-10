import { Request, Response } from "express";
import { createPromoSchema, updatePromoSchema, promoIdSchema, shippingFeeSchema } from "../validators/promoSchemas";
import * as adminPromoService from "../services/adminPromoService";

function serverError(res: Response, error: any) {
  if (error.code === "23505") {
    res.status(409).json({ message: "A promo with this code already exists" });
    return;
  }
  if (error.code === "23503") {
    res.status(400).json({ message: "Unknown category id" });
    return;
  }
  if (error.code === "23514") {
    res.status(400).json({ message: "Promo values don't match its type" });
    return;
  }
  console.log(error);
  res.status(500).json({ message: "Something went wrong" });
}

export async function listPromos(req: Request, res: Response) {
  try {
    res.json({ promos: await adminPromoService.listPromos() });
  } catch (error) {
    serverError(res, error);
  }
}

export async function createPromo(req: Request, res: Response) {
  const body = createPromoSchema.safeParse(req.body);
  if (body.success === false) {
    res.status(400).json({ message: "Invalid promo", errors: body.error.issues });
    return;
  }
  try {
    const promo = await adminPromoService.createPromo(body.data);
    res.status(201).json({ message: "Promo created", promo: promo });
  } catch (error) {
    serverError(res, error);
  }
}

export async function updatePromo(req: Request, res: Response) {
  const id = promoIdSchema.safeParse(req.params.id);
  const body = updatePromoSchema.safeParse(req.body);
  if (id.success === false || body.success === false) {
    res.status(400).json({ message: "Invalid id or body" });
    return;
  }
  try {
    const promo = await adminPromoService.updatePromo(id.data, body.data);
    if (promo === null) {
      res.status(404).json({ message: "Promo not found" });
      return;
    }
    res.json({ message: "Promo updated", promo: promo });
  } catch (error) {
    serverError(res, error);
  }
}

export async function listRedemptions(req: Request, res: Response) {
  const id = promoIdSchema.safeParse(req.params.id);
  if (id.success === false) {
    res.status(400).json({ message: "Invalid id" });
    return;
  }
  try {
    res.json({ redemptions: await adminPromoService.listRedemptions(id.data) });
  } catch (error) {
    serverError(res, error);
  }
}

export async function togglePromos(req: Request, res: Response) {
  if (typeof req.body.enabled !== "boolean") {
    res.status(400).json({ message: "Send { \"enabled\": true } or { \"enabled\": false }" });
    return;
  }
  try {
    await adminPromoService.setPromosEnabled(req.body.enabled);
    let label = "disabled";
    if (req.body.enabled === true) {
      label = "enabled";
    }
    res.json({ message: "Promos " + label });
  } catch (error) {
    serverError(res, error);
  }
}

export async function setShippingFee(req: Request, res: Response) {
  const body = shippingFeeSchema.safeParse(req.body);
  if (body.success === false) {
    res.status(400).json({ message: "Shipping fee must be between 0 and 10000" });
    return;
  }
  try {
    await adminPromoService.setShippingFee(body.data.value);
    res.json({ message: "Shipping fee updated", value: body.data.value });
  } catch (error) {
    serverError(res, error);
  }
}