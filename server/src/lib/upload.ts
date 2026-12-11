import fs from "fs";
import path from "path";
import crypto from "crypto";
import multer from "multer";
import { Request, Response, NextFunction } from "express";
import { v2 as cloudinary } from "cloudinary";

const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp"
};

// ================= Cloudinary =================
// Live server: disk is wiped on restart → we ALSO copy each upload to Cloudinary.
// If the keys are missing (local dev without keys), we skip Cloudinary.
function cloudinaryReady(): boolean {
  if (process.env.CLOUDINARY_CLOUD_NAME === undefined) {
    return false;
  }
  if (process.env.CLOUDINARY_API_KEY === undefined) {
    return false;
  }
  if (process.env.CLOUDINARY_API_SECRET === undefined) {
    return false;
  }
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
  });
  return true;
}

// "products/p12-3f9a1c2b.jpg" → public_id "products/p12-3f9a1c2b"
function toPublicId(imagePath: string): string {
  const extension = path.extname(imagePath);
  return imagePath.substring(0, imagePath.length - extension.length);
}

// Runs multer first (saves to disk), then copies the saved file to Cloudinary
function withCloudinary(multerHandler: any, folderPrefix: string) {
  return function (req: Request, res: Response, callback: NextFunction) {
    multerHandler(req, res, async function (err: any) {
      if (err) {
        callback(err);
        return;
      }
      if (req.file === undefined) {
        callback();
        return;
      }
      if (cloudinaryReady() === false) {
        callback();
        return;
      }
      try {
        const imagePath = folderPrefix + req.file.filename;
        await cloudinary.uploader.upload(req.file.path, {
          public_id: toPublicId(imagePath),
          overwrite: true
        });
        callback();
      } catch (uploadError) {
        console.error("Cloudinary upload failed:", uploadError);
        callback(new Error("UPLOAD_FAILED"));
      }
    });
  };
}

function deleteFromCloudinary(imagePath: string) {
  if (cloudinaryReady() === false) {
    return;
  }
  cloudinary.uploader.destroy(toPublicId(imagePath)).catch(function (err) {
    console.error("Cloudinary delete failed:", err);
  });
}

// ================= Product images =================
// Files: server/public/images/products   DB: "products/p12-3f9a1c2b.jpg"
export const PRODUCT_IMAGE_DIR = path.join(process.cwd(), "public", "images", "products");
export const PRODUCT_IMAGE_URL_PREFIX = "products/";

fs.mkdirSync(PRODUCT_IMAGE_DIR, { recursive: true });

const productStorage = multer.diskStorage({
  destination: function (req, file, callback) {
    callback(null, PRODUCT_IMAGE_DIR);
  },
  // "p12-3f9a1c2b.jpg" → random part means two uploads never overwrite each other
  filename: function (req, file, callback) {
    const extension = ALLOWED_TYPES[file.mimetype];
    const randomPart = crypto.randomUUID().substring(0, 8);
    callback(null, "p" + req.params.id + "-" + randomPart + extension);
  }
});

const productMulter = multer({
  storage: productStorage,
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },   // 2 MB, one file
  fileFilter: function (req, file, callback) {
    if (ALLOWED_TYPES[file.mimetype] === undefined) {
      callback(new Error("ONLY_IMAGES"));
      return;
    }
    callback(null, true);
  }
}).single("image");

export const productImageUpload = withCloudinary(productMulter, PRODUCT_IMAGE_URL_PREFIX);

// Delete a product file we saved (ignore if it's already gone)
export function deleteProductImageFile(imagePath: string) {
  if (imagePath.startsWith(PRODUCT_IMAGE_URL_PREFIX) === false) {
    return; // never delete files outside our folder
  }
  fs.unlink(path.join(PRODUCT_IMAGE_DIR, path.basename(imagePath)), function () {
    // ignore errors
  });
  deleteFromCloudinary(imagePath);
}

// ================= Hero banner images =================
// Files: server/public/images/hero   DB: "hero/banner7-3f9a1c2b.jpg"
export const HERO_IMAGE_DIR = path.join(process.cwd(), "public", "images", "hero");
export const HERO_IMAGE_URL_PREFIX = "hero/";

fs.mkdirSync(HERO_IMAGE_DIR, { recursive: true });

const heroStorage = multer.diskStorage({
  destination: function (req, file, callback) {
    callback(null, HERO_IMAGE_DIR);
  },
  filename: function (req, file, callback) {
    const extension = ALLOWED_TYPES[file.mimetype];
    const randomPart = crypto.randomUUID().substring(0, 8);
    callback(null, "banner" + req.params.id + "-" + randomPart + extension);
  }
});

const heroMulter = multer({
  storage: heroStorage,
  limits: { fileSize: 4 * 1024 * 1024, files: 1 },   // hero photos are bigger (1600px wide)
  fileFilter: function (req, file, callback) {
    if (ALLOWED_TYPES[file.mimetype] === undefined) {
      callback(new Error("ONLY_IMAGES"));
      return;
    }
    callback(null, true);
  }
}).single("image");

export const heroImageUpload = withCloudinary(heroMulter, HERO_IMAGE_URL_PREFIX);

export function deleteHeroImageFile(imagePath: string | null) {
  if (imagePath === null || imagePath.startsWith(HERO_IMAGE_URL_PREFIX) === false) {
    return;
  }
  fs.unlink(path.join(HERO_IMAGE_DIR, path.basename(imagePath)), function () {
    // ignore errors
  });
  deleteFromCloudinary(imagePath);
}