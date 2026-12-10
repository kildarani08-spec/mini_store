import { Request, Response } from "express";
import {
  idParamSchema, updateProductSchema, pageSizeSchema,
  updateMenuItemSchema, createFilterSchema, createSortSchema
} from "../validators/adminSchemas";
import * as adminService from "../services/adminService";

function sendServerError(res: Response, error: any) {
  if (error.code === "23505") {
    res.status(409).json({ message: "That key already exists" });
    return;
  }
  console.log(error);
  res.status(500).json({ message: "Something went wrong" });
}

export async function updateProduct(req: Request, res: Response) {
  const id = idParamSchema.safeParse(req.params.id);
  const body = updateProductSchema.safeParse(req.body);
  if (id.success === false || body.success === false) {
    res.status(400).json({ message: "Invalid id or body" });
    return;
  }
  try {
    const product = await adminService.updateProduct(id.data, body.data);
    if (product === null) {
      res.status(404).json({ message: "Product not found" });
      return;
    }
    res.json({ message: "Product updated", product: product });
  } catch (error) {
    sendServerError(res, error);
  }
}

export async function setPageSize(req: Request, res: Response) {
  const body = pageSizeSchema.safeParse(req.body);
  if (body.success === false) {
    res.status(400).json({ message: "Page size must be between 1 and 48" });
    return;
  }
  try {
    await adminService.setPageSize(body.data.value);
    res.json({ message: "Page size updated", value: body.data.value });
  } catch (error) {
    sendServerError(res, error);
  }
}

function makeMenuUpdater(table: "filter_options" | "sort_options") {
  return async function (req: Request, res: Response) {
    const id = idParamSchema.safeParse(req.params.id);
    const body = updateMenuItemSchema.safeParse(req.body);
    if (id.success === false || body.success === false) {
      res.status(400).json({ message: "Invalid id or body" });
      return;
    }
    try {
      const item = await adminService.updateMenuItem(table, id.data, body.data);
      if (item === null) {
        res.status(404).json({ message: "Not found" });
        return;
      }
      res.json({ message: "Updated", item: item });
    } catch (error) {
      sendServerError(res, error);
    }
  };
}

export const updateFilter = makeMenuUpdater("filter_options");
export const updateSort = makeMenuUpdater("sort_options");

export async function createFilter(req: Request, res: Response) {
  const body = createFilterSchema.safeParse(req.body);
  if (body.success === false) {
    res.status(400).json({ message: "Invalid body", errors: body.error.issues });
    return;
  }
  try {
    const result: any = await adminService.createFilter(body.data);
    if (result.ok === false) {
      res.status(400).json({ message: result.message });
      return;
    }
    res.status(201).json({ message: "Filter created", filter: result.data });
  } catch (error) {
    sendServerError(res, error);
  }
}

export async function createSort(req: Request, res: Response) {
  const body = createSortSchema.safeParse(req.body);
  if (body.success === false) {
    res.status(400).json({ message: "Invalid body", errors: body.error.issues });
    return;
  }
  try {
    const result: any = await adminService.createSort(body.data);
    if (result.ok === false) {
      res.status(400).json({ message: result.message });
      return;
    }
    res.status(201).json({ message: "Sort created", sort: result.data });
  } catch (error) {
    sendServerError(res, error);
  }
}

export async function clearCache(req: Request, res: Response) {
  try {
    await adminService.clearAllCache();
    res.json({ message: "All caches refreshed" });
  } catch (error) {
    sendServerError(res, error);
  }
}