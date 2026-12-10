import { Request, Response } from "express";
import { createAddressSchema, updateAddressSchema, addressIdSchema } from "../validators/addressSchemas";
import * as addressService from "../services/addressService";
import { ADDRESS_SETTINGS } from "../config/accountConfig";

function serverError(res: Response, error: any) {
  console.log(error);
  res.status(500).json({ message: "Something went wrong" });
}

// GET /addresses
export async function listAddresses(req: Request, res: Response) {
  try {
    const addresses = await addressService.listAddresses(res.locals.userId);
    res.json({ addresses: addresses });
  } catch (error) {
    serverError(res, error);
  }
}

// POST /addresses
export async function createAddress(req: Request, res: Response) {
  const body = createAddressSchema.safeParse(req.body);
  if (body.success === false) {
    res.status(400).json({ message: "Invalid address", errors: body.error.issues });
    return;
  }
  try {
    const result = await addressService.createAddress(res.locals.userId, body.data, ADDRESS_SETTINGS.maxPerUser);
    if (result.ok === false) {
      res.status(result.status).json({ message: result.message });
      return;
    }
    res.status(201).json({ message: result.message, address: result.address });
  } catch (error) {
    serverError(res, error);
  }
}

// PATCH /addresses/:id
export async function updateAddress(req: Request, res: Response) {
  const id = addressIdSchema.safeParse(req.params.id);
  const body = updateAddressSchema.safeParse(req.body);
  if (id.success === false || body.success === false) {
    res.status(400).json({ message: "Invalid id or body" });
    return;
  }
  try {
    const address = await addressService.updateAddress(res.locals.userId, id.data, body.data);
    if (address === null) {
      res.status(404).json({ message: "Address not found" });
      return;
    }
    res.json({ message: "Address updated", address: address });
  } catch (error) {
    serverError(res, error);
  }
}

// DELETE /addresses/:id
export async function deleteAddress(req: Request, res: Response) {
  const id = addressIdSchema.safeParse(req.params.id);
  if (id.success === false) {
    res.status(400).json({ message: "Invalid id" });
    return;
  }
  try {
    const deleted = await addressService.deleteAddress(res.locals.userId, id.data);
    if (deleted === false) {
      res.status(404).json({ message: "Address not found" });
      return;
    }
    res.json({ message: "Address deleted" });
  } catch (error) {
    serverError(res, error);
  }
}

// POST /addresses/:id/default
export async function setDefaultAddress(req: Request, res: Response) {
  const id = addressIdSchema.safeParse(req.params.id);
  if (id.success === false) {
    res.status(400).json({ message: "Invalid id" });
    return;
  }
  try {
    const updated = await addressService.setDefaultAddress(res.locals.userId, id.data);
    if (updated === false) {
      res.status(404).json({ message: "Address not found" });
      return;
    }
    res.json({ message: "Default address updated" });
  } catch (error) {
    serverError(res, error);
  }
}   