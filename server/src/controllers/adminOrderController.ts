import { Request, Response } from "express";
import { adminOrderNumberSchema, adminListOrdersSchema, shipOrderSchema, orderNoteSchema } from "../validators/adminSchemas";
import * as adminOrderService from "../services/adminOrderService";

function serverError(res: Response, error: any) {
  console.log(error);
  res.status(500).json({ message: "Something went wrong" });
}

function readNote(body: any) {
  const parsed = orderNoteSchema.safeParse(body);
  if (parsed.success === true && parsed.data.note !== undefined) {
    return parsed.data.note;
  }
  return null;
}

function sendResult(res: Response, result: any) {
  if (result.ok === false) {
    res.status(result.status).json({ message: result.message });
    return;
  }
  res.json({ message: result.message });
}

// GET /admin/orders
export async function listOrders(req: Request, res: Response) {
  const query = adminListOrdersSchema.safeParse(req.query);
  if (query.success === false) {
    res.status(400).json({ message: "Invalid query" });
    return;
  }
  try {
    const needsRefund = query.data.needsRefund === "true";
    const result = await adminOrderService.listOrders(query.data.status, needsRefund, query.data.cursor, query.data.limit);
    res.json(result);
  } catch (error) {
    serverError(res, error);
  }
}

// GET /admin/orders/:orderNumber
export async function getOrder(req: Request, res: Response) {
  const orderNumber = adminOrderNumberSchema.safeParse(req.params.orderNumber);
  if (orderNumber.success === false) {
    res.status(400).json({ message: "Invalid order number" });
    return;
  }
  try {
    const order = await adminOrderService.getOrderAdmin(orderNumber.data);
    if (order === null) {
      res.status(404).json({ message: "Order not found" });
      return;
    }
    res.json(order);
  } catch (error) {
    serverError(res, error);
  }
}

// POST /admin/orders/:orderNumber/ship
export async function shipOrder(req: Request, res: Response) {
  const orderNumber = adminOrderNumberSchema.safeParse(req.params.orderNumber);
  const body = shipOrderSchema.safeParse(req.body);
  if (orderNumber.success === false || body.success === false) {
    res.status(400).json({ message: "Order number, carrier and tracking number are required" });
    return;
  }
  let note = null;
  if (body.data.note !== undefined) {
    note = body.data.note;
  }
  try {
    const result = await adminOrderService.shipOrder(orderNumber.data, res.locals.userId, body.data.carrier, body.data.trackingNumber, note);
    sendResult(res, result);
  } catch (error) {
    serverError(res, error);
  }
}

// POST /admin/orders/:orderNumber/deliver | /cancel | /refund
function makeAction(action: "deliver" | "cancel" | "refund") {
  return async function (req: Request, res: Response) {
    const orderNumber = adminOrderNumberSchema.safeParse(req.params.orderNumber);
    if (orderNumber.success === false) {
      res.status(400).json({ message: "Invalid order number" });
      return;
    }
    const note = readNote(req.body);
    try {
      let result = null;
      if (action === "deliver") {
        result = await adminOrderService.deliverOrder(orderNumber.data, res.locals.userId, note);
      } else if (action === "cancel") {
        result = await adminOrderService.cancelOrder(orderNumber.data, res.locals.userId, note);
      } else {
        result = await adminOrderService.refundOrder(orderNumber.data, res.locals.userId, note);
      }
      sendResult(res, result);
    } catch (error) {
      serverError(res, error);
    }
  };
}

export const deliverOrder = makeAction("deliver");
export const cancelOrder = makeAction("cancel");
export const refundOrder = makeAction("refund");