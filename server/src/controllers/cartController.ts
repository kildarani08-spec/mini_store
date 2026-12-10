import { Request, Response } from "express";
import { addItemSchema, updateItemSchema, cartItemIdSchema } from "../validators/cartSchemas";
import * as cartService from "../services/cartService";
import { readGuestToken, createGuestToken } from "../lib/guestToken";
import { getStoreConfig, getNumberSetting } from "../services/storeConfigService";

async function getMaxQty() {
  const config = await getStoreConfig();
  return getNumberSetting(config, "cart_max_qty_per_item", 10);
}

// For reading: never creates a guest cookie
function getOwnerForRead(req: Request, res: Response) {
  if (res.locals.userId !== undefined) {
    return { userId: res.locals.userId, guestToken: null };
  }
  return { userId: null, guestToken: readGuestToken(req) };
}

// For adding: creates a guest cookie if the guest doesn't have one yet
function getOwnerForWrite(req: Request, res: Response) {
  if (res.locals.userId !== undefined) {
    return { userId: res.locals.userId, guestToken: null };
  }
  let guestToken = readGuestToken(req);
  if (guestToken === null) {
    guestToken = createGuestToken(res);
  }
  return { userId: null, guestToken: guestToken };
}

// GET /cart
export async function getCart(req: Request, res: Response) {
  try {
    const owner = getOwnerForRead(req, res);
    const cartId = await cartService.findCartId(owner);
    const cart = await cartService.getCartDetails(cartId);
    res.json(cart);
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
}

// POST /cart/items
export async function addItem(req: Request, res: Response) {
  const body = addItemSchema.safeParse(req.body);
  if (body.success === false) {
    res.status(400).json({ message: "Invalid body", errors: body.error.issues });
    return;
  }

  try {
    const owner = getOwnerForWrite(req, res);
    const cartId = await cartService.getOrCreateCartId(owner);
    const maxQty = await getMaxQty();

    const result = await cartService.addItem(cartId, body.data.variantId, body.data.quantity, maxQty);
    if (result.ok === false) {
      res.status(result.status).json({ message: result.message });
      return;
    }

    const cart = await cartService.getCartDetails(cartId);
    res.json({ message: result.message, cart: cart });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
}

// PATCH /cart/items/:id
export async function updateItem(req: Request, res: Response) {
  const itemId = cartItemIdSchema.safeParse(req.params.id);
  const body = updateItemSchema.safeParse(req.body);
  if (itemId.success === false || body.success === false) {
    res.status(400).json({ message: "Invalid id or body" });
    return;
  }

  try {
    const owner = getOwnerForRead(req, res);
    const cartId = await cartService.findCartId(owner);
    if (cartId === null) {
      res.status(404).json({ message: "Cart not found" });
      return;
    }

    const maxQty = await getMaxQty();
    const result = await cartService.updateItem(cartId, itemId.data, body.data.quantity, maxQty);
    if (result.ok === false) {
      res.status(result.status).json({ message: result.message });
      return;
    }

    const cart = await cartService.getCartDetails(cartId);
    res.json({ message: result.message, cart: cart });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
}

// DELETE /cart/items/:id
export async function removeItem(req: Request, res: Response) {
  const itemId = cartItemIdSchema.safeParse(req.params.id);
  if (itemId.success === false) {
    res.status(400).json({ message: "Invalid id" });
    return;
  }

  try {
    const owner = getOwnerForRead(req, res);
    const cartId = await cartService.findCartId(owner);
    if (cartId === null) {
      res.status(404).json({ message: "Cart not found" });
      return;
    }

    const removed = await cartService.removeItem(cartId, itemId.data);
    if (removed === false) {
      res.status(404).json({ message: "Cart item not found" });
      return;
    }

    const cart = await cartService.getCartDetails(cartId);
    res.json({ message: "Item removed", cart: cart });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
}