import { Request, Response } from "express";
import * as adminBannerService from "../services/adminBannerService";
import { bannerIdSchema, createBannerSchema, updateBannerSchema } from "../validators/adminContentSchemas";
import { heroImageUpload, deleteHeroImageFile, HERO_IMAGE_URL_PREFIX } from "../lib/upload";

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

export async function listBanners(req: Request, res: Response) {
  try {
    const banners = await adminBannerService.listBanners();
    res.json({ banners: banners });
  } catch (error) {
    serverError(res, error);
  }
}

export async function getBanner(req: Request, res: Response) {
  const id = bannerIdSchema.safeParse(req.params.id);
  if (id.success === false) {
    res.status(400).json({ message: "Invalid banner id" });
    return;
  }
  try {
    const banner = await adminBannerService.getBanner(id.data);
    if (banner === null) {
      res.status(404).json({ message: "Banner not found" });
      return;
    }
    res.json(banner);
  } catch (error) {
    serverError(res, error);
  }
}

export async function createBanner(req: Request, res: Response) {
  const body = createBannerSchema.safeParse(req.body);
  if (body.success === false) {
    res.status(400).json({ message: firstIssue(body.error) });
    return;
  }
  try {
    sendResult(res, await adminBannerService.createBanner(body.data), 201);
  } catch (error) {
    serverError(res, error);
  }
}

export async function updateBanner(req: Request, res: Response) {
  const id = bannerIdSchema.safeParse(req.params.id);
  const body = updateBannerSchema.safeParse(req.body);
  if (id.success === false) {
    res.status(400).json({ message: "Invalid banner id" });
    return;
  }
  if (body.success === false) {
    res.status(400).json({ message: firstIssue(body.error) });
    return;
  }
  try {
    sendResult(res, await adminBannerService.updateBanner(id.data, body.data), 200);
  } catch (error) {
    serverError(res, error);
  }
}

export async function deleteBanner(req: Request, res: Response) {
  const id = bannerIdSchema.safeParse(req.params.id);
  if (id.success === false) {
    res.status(400).json({ message: "Invalid banner id" });
    return;
  }
  try {
    sendResult(res, await adminBannerService.deleteBanner(id.data), 200);
  } catch (error) {
    serverError(res, error);
  }
}

// POST /admin/banners/:id/image   (form-data: image=<file>)
export function uploadBannerImage(req: Request, res: Response) {
  heroImageUpload(req, res, async function (uploadError: any) {
    if (uploadError) {
      if (uploadError.code === "LIMIT_FILE_SIZE") {
        res.status(400).json({ message: "Image must be 4 MB or smaller" });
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
    const id = bannerIdSchema.safeParse(req.params.id);
    if (id.success === false) {
      deleteHeroImageFile(HERO_IMAGE_URL_PREFIX + req.file.filename);
      res.status(400).json({ message: "Invalid banner id" });
      return;
    }
    try {
      sendResult(res, await adminBannerService.setBannerImage(id.data, req.file.filename), 200);
    } catch (error) {
      serverError(res, error);
    }
  });
}