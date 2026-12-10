import { Request, Response } from "express";
import * as adminProductService from "../services/adminProductService";
import { productImageUpload, deleteProductImageFile, PRODUCT_IMAGE_URL_PREFIX } from "../lib/upload";
import {
  productIdSchema, listProductsSchema, createProductSchema, updateProductSchema,
  createVariantSchema, updateVariantSchema
} from "../validators/adminProductSchemas";
import { bumpProductCacheVersion } from "../lib/productCache";
import { z } from "zod";
import { generateProductDescription } from "../services/aiProductService";
import { LlmError } from "../lib/llm";
import { scheduleEmbeddingRefresh } from "../services/embeddingService";
function serverError(res: Response, error: any) {
  console.log(error);
  res.status(500).json({ message: "Something went wrong" });
}

// Zod error → one readable message ("price: Number must be greater than 0")
function firstIssue(error: any) {
  const issue = error.issues[0];
  if (issue.path.length > 0) {
    return issue.path.join(".") + ": " + issue.message;
  }
  return issue.message;
}

async function sendResult(res: Response, result: any, successStatus: number) {
  if (result.ok === false) {
    res.status(result.status).json({ message: result.message });
    return;
  }
  await bumpProductCacheVersion();
  scheduleEmbeddingRefresh();      // no await → admin save stays fast   // a product changed → shop cache is now old
  res.status(successStatus).json(result);
}
export async function listCategories(req: Request, res: Response) {
  try {
    const categories = await adminProductService.listCategories();
    res.json({ categories: categories });
  } catch (error) {
    serverError(res, error);
  }
}

// GET /admin/products
export async function listProducts(req: Request, res: Response) {
  const query = listProductsSchema.safeParse(req.query);
  if (query.success === false) {
    res.status(400).json({ message: firstIssue(query.error) });
    return;
  }
  try {
    const result = await adminProductService.listProducts(query.data);
    res.json(result);
  } catch (error) {
    serverError(res, error);
  }
}

// GET /admin/products/:id
export async function getProduct(req: Request, res: Response) {
  const id = productIdSchema.safeParse(req.params.id);
  if (id.success === false) {
    res.status(400).json({ message: "Invalid product id" });
    return;
  }
  try {
    const product = await adminProductService.getProduct(id.data);
    if (product === null) {
      res.status(404).json({ message: "Product not found" });
      return;
    }
    res.json(product);
  } catch (error) {
    serverError(res, error);
  }
}

// POST /admin/products
export async function createProduct(req: Request, res: Response) {
  const body = createProductSchema.safeParse(req.body);
  if (body.success === false) {
    res.status(400).json({ message: firstIssue(body.error) });
    return;
  }
  try {
    const result = await adminProductService.createProduct(body.data);
    await sendResult(res, result, 201);
  } catch (error) {
    serverError(res, error);
  }
}

// PATCH /admin/products/:id
export async function updateProduct(req: Request, res: Response) {
  const id = productIdSchema.safeParse(req.params.id);
  const body = updateProductSchema.safeParse(req.body);
  if (id.success === false) {
    res.status(400).json({ message: "Invalid product id" });
    return;
  }
  if (body.success === false) {
    res.status(400).json({ message: firstIssue(body.error) });
    return;
  }
  try {
    const result = await adminProductService.updateProduct(id.data, body.data);
    await sendResult(res, result, 200);
  } catch (error) {
    serverError(res, error);
  }
}

// POST /admin/products/:id/variants
export async function addVariant(req: Request, res: Response) {
  const id = productIdSchema.safeParse(req.params.id);
  const body = createVariantSchema.safeParse(req.body);
  if (id.success === false) {
    res.status(400).json({ message: "Invalid product id" });
    return;
  }
  if (body.success === false) {
    res.status(400).json({ message: firstIssue(body.error) });
    return;
  }
  try {
    const result = await adminProductService.addVariant(id.data, body.data);
    await sendResult(res, result, 201);
  } catch (error) {
    serverError(res, error);
  }
}

// PATCH /admin/products/:id/variants/:variantId
export async function updateVariant(req: Request, res: Response) {
  const id = productIdSchema.safeParse(req.params.id);
  const variantId = productIdSchema.safeParse(req.params.variantId);
  const body = updateVariantSchema.safeParse(req.body);
  if (id.success === false || variantId.success === false) {
    res.status(400).json({ message: "Invalid id" });
    return;
  }
  if (body.success === false) {
    res.status(400).json({ message: firstIssue(body.error) });
    return;
  }
  try {
    const result = await adminProductService.updateVariant(id.data, variantId.data, body.data);
    sendResult(res, result, 200);
  } catch (error) {
    serverError(res, error);
  }
}

// DELETE /admin/products/:id/variants/:variantId
export async function deleteVariant(req: Request, res: Response) {
  const id = productIdSchema.safeParse(req.params.id);
  const variantId = productIdSchema.safeParse(req.params.variantId);
  if (id.success === false || variantId.success === false) {
    res.status(400).json({ message: "Invalid id" });
    return;
  }
  try {
    const result = await adminProductService.deleteVariant(id.data, variantId.data);
    await sendResult(res, result, 200);
  } catch (error) {
    serverError(res, error);
  }
}

// POST /admin/products/:id/images   (form-data: image=<file>, color=Blue)
export function uploadImage(req: Request, res: Response) {
  productImageUpload(req, res, async function (uploadError: any) {
    if (uploadError) {
      if (uploadError.code === "LIMIT_FILE_SIZE") {
        res.status(400).json({ message: "Image must be 2 MB or smaller" });
      } else if (uploadError.message === "ONLY_IMAGES") {
        res.status(400).json({ message: "Only JPG, PNG or WEBP images are allowed" });
      } else {
        res.status(400).json({ message: "Upload failed" });
      }
      return;
    }
    if (req.file === undefined) {
      res.status(400).json({ message: "Choose an image to upload" });
      return;
    }

    const savedPath = PRODUCT_IMAGE_URL_PREFIX + req.file.filename;
    const id = productIdSchema.safeParse(req.params.id);
    let color = "";
    if (typeof req.body.color === "string") {
      color = req.body.color.trim();
    }
    if (id.success === false || color === "") {
      deleteProductImageFile(savedPath);
      res.status(400).json({ message: "Product and color are required" });
      return;
    }

    try {
      const result = await adminProductService.addImage(id.data, color, req.file.filename);
      await sendResult(res, result, 201);
    } catch (error) {
      deleteProductImageFile(savedPath);
      serverError(res, error);
    }
  });
}

// POST /admin/products/:id/images/:imageId/first
export async function makeImageFirst(req: Request, res: Response) {
  const id = productIdSchema.safeParse(req.params.id);
  const imageId = productIdSchema.safeParse(req.params.imageId);
  if (id.success === false || imageId.success === false) {
    res.status(400).json({ message: "Invalid id" });
    return;
  }
  try {
    const result = await adminProductService.makeImageFirst(id.data, imageId.data);
    await sendResult(res, result, 200);
  } catch (error) {
    serverError(res, error);
  }
}

// DELETE /admin/products/:id/images/:imageId
export async function deleteImage(req: Request, res: Response) {
  const id = productIdSchema.safeParse(req.params.id);
  const imageId = productIdSchema.safeParse(req.params.imageId);
  if (id.success === false || imageId.success === false) {
    res.status(400).json({ message: "Invalid id" });
    return;
  }
  try {
    const result = await adminProductService.deleteImage(id.data, imageId.data);
    await sendResult(res, result, 200);
  } catch (error) {
    serverError(res, error);
  }
}
// ---------- ✨ AI description ----------
const aiDescriptionSchema = z.object({
  name: z.string().trim().min(2).max(100),
  categoryName: z.string().trim().max(100).optional(),
  colors: z.array(z.string().trim().max(30)).max(10).default([]),
  sizes: z.array(z.string().trim().max(10)).max(15).default([]),
  notes: z.string().trim().max(300).optional()
});

// AI failure → friendly message; the admin can still write it by hand (graceful fallback)
const AI_ERRORS: Record<string, { status: number; message: string }> = {
  NOT_CONFIGURED: { status: 503, message: "AI isn't set up on this server yet." },
  TIMEOUT: { status: 504, message: "AI took too long. Please try again." },
  RATE_LIMITED: { status: 429, message: "AI limit reached for now. Try again in a minute." }
};

// POST /admin/ai/product-description
export async function aiProductDescription(req: Request, res: Response) {
  const body = aiDescriptionSchema.safeParse(req.body);
  if (body.success === false) {
    res.status(400).json({ message: firstIssue(body.error) });
    return;
  }
  try {
    const result = await generateProductDescription(body.data);
    res.json(result);
  } catch (error: any) {
    if (error instanceof LlmError) {
      const known = AI_ERRORS[error.code];
      if (known !== undefined) {
        res.status(known.status).json({ message: known.message });
        return;
      }
      res.status(502).json({ message: "AI couldn't write a description right now. Please try again or write it yourself." });
      return;
    }
    serverError(res, error);
  }
}