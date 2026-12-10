import { Request, Response } from "express";
import * as adminCollectionService from "../services/adminCollectionService";
import {
  collectionIdSchema, createCollectionSchema, updateCollectionSchema,
  collectionProductSchema, collectionOrderSchema
} from "../validators/adminContentSchemas";

function serverError(res: Response, error: any) {
  console.log(error);
  res.status(500).json({ message: "Something went wrong" });
}

function firstIssue(error: any) {
  const issue = error.issues[0];
  if (issue.path.length > 0) {
    return issue.path.join(".") + ": " + issue.message;
  }
  return issue.message;
}

function sendResult(res: Response, result: any, successStatus: number) {
  if (result.ok === false) {
    res.status(result.status).json({ message: result.message });
    return;
  }
  res.status(successStatus).json(result);
}

function readId(req: Request, res: Response) {
  const id = collectionIdSchema.safeParse(req.params.id);
  if (id.success === false) {
    res.status(400).json({ message: "Invalid collection id" });
    return null;
  }
  return id.data;
}

export async function listCategories(req: Request, res: Response) {
  try {
    res.json({ categories: await adminCollectionService.listAllCategories() });
  } catch (error) {
    serverError(res, error);
  }
}

export async function listCollections(req: Request, res: Response) {
  try {
    res.json({ collections: await adminCollectionService.listCollections() });
  } catch (error) {
    serverError(res, error);
  }
}

export async function getCollection(req: Request, res: Response) {
  const id = readId(req, res);
  if (id === null) {
    return;
  }
  try {
    const collection = await adminCollectionService.getCollection(id);
    if (collection === null) {
      res.status(404).json({ message: "Collection not found" });
      return;
    }
    res.json(collection);
  } catch (error) {
    serverError(res, error);
  }
}

export async function createCollection(req: Request, res: Response) {
  const body = createCollectionSchema.safeParse(req.body);
  if (body.success === false) {
    res.status(400).json({ message: firstIssue(body.error) });
    return;
  }
  try {
    sendResult(res, await adminCollectionService.createCollection(body.data), 201);
  } catch (error) {
    serverError(res, error);
  }
}

export async function updateCollection(req: Request, res: Response) {
  const id = readId(req, res);
  if (id === null) {
    return;
  }
  const body = updateCollectionSchema.safeParse(req.body);
  if (body.success === false) {
    res.status(400).json({ message: firstIssue(body.error) });
    return;
  }
  try {
    sendResult(res, await adminCollectionService.updateCollection(id, body.data), 200);
  } catch (error) {
    serverError(res, error);
  }
}

export async function deleteCollection(req: Request, res: Response) {
  const id = readId(req, res);
  if (id === null) {
    return;
  }
  try {
    sendResult(res, await adminCollectionService.deleteCollection(id), 200);
  } catch (error) {
    serverError(res, error);
  }
}

export async function addProduct(req: Request, res: Response) {
  const id = readId(req, res);
  if (id === null) {
    return;
  }
  const body = collectionProductSchema.safeParse(req.body);
  if (body.success === false) {
    res.status(400).json({ message: "Invalid product" });
    return;
  }
  try {
    sendResult(res, await adminCollectionService.addProduct(id, body.data.productId), 201);
  } catch (error) {
    serverError(res, error);
  }
}

export async function removeProduct(req: Request, res: Response) {
  const id = readId(req, res);
  const productId = collectionIdSchema.safeParse(req.params.productId);
  if (id === null) {
    return;
  }
  if (productId.success === false) {
    res.status(400).json({ message: "Invalid product" });
    return;
  }
  try {
    sendResult(res, await adminCollectionService.removeProduct(id, productId.data), 200);
  } catch (error) {
    serverError(res, error);
  }
}

export async function reorderProducts(req: Request, res: Response) {
  const id = readId(req, res);
  if (id === null) {
    return;
  }
  const body = collectionOrderSchema.safeParse(req.body);
  if (body.success === false) {
    res.status(400).json({ message: "Invalid order" });
    return;
  }
  try {
    sendResult(res, await adminCollectionService.reorderProducts(id, body.data.productIds), 200);
  } catch (error) {
    serverError(res, error);
  }
}