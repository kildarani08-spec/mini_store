import fs from "fs";
import path from "path";
import crypto from "crypto";
import multer from "multer";

const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp"
};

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

export const productImageUpload = multer({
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

// Delete a product file we saved (ignore if it's already gone)
export function deleteProductImageFile(imagePath: string) {
  if (imagePath.startsWith(PRODUCT_IMAGE_URL_PREFIX) === false) {
    return; // never delete files outside our folder
  }
  fs.unlink(path.join(PRODUCT_IMAGE_DIR, path.basename(imagePath)), function () {
    // ignore errors
  });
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

export const heroImageUpload = multer({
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

export function deleteHeroImageFile(imagePath: string | null) {
  if (imagePath === null || imagePath.startsWith(HERO_IMAGE_URL_PREFIX) === false) {
    return;
  }
  fs.unlink(path.join(HERO_IMAGE_DIR, path.basename(imagePath)), function () {
    // ignore errors
  });
}