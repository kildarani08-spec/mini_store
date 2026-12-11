import "dotenv/config";
import fs from "fs";
import path from "path";
import { v2 as cloudinary } from "cloudinary";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

const IMAGES_DIR = path.join(process.cwd(), "public", "images");
// collect every file inside a folder (and its sub-folders)
function listFiles(folder: string): string[] {
  const result: string[] = [];
  const names = fs.readdirSync(folder);
  for (let i = 0; i < names.length; i++) {
    const fullPath = path.join(folder, names[i]);
    if (fs.statSync(fullPath).isDirectory()) {
      const inner = listFiles(fullPath);
      for (let j = 0; j < inner.length; j++) {
        result.push(inner[j]);
      }
    } else if (names[i] !== ".DS_Store") {
      result.push(fullPath);
    }
  }
  return result;
}

async function main() {
  const files = listFiles(IMAGES_DIR);
  console.log("Found " + files.length + " files");

  let ok = 0;
  for (let i = 0; i < files.length; i++) {
    // "products/shoe1.jpg" → public_id "products/shoe1"
    const relative = path.relative(IMAGES_DIR, files[i]).split(path.sep).join("/");
    const ext = path.extname(relative);
    const publicId = relative.substring(0, relative.length - ext.length);

    try {
      await cloudinary.uploader.upload(files[i], {
        public_id: publicId,
        overwrite: true
      });
      ok = ok + 1;
      console.log("✓ " + relative);
    } catch (err) {
      console.log("✗ " + relative, err);
    }
  }
  console.log("Uploaded " + ok + " of " + files.length);
}

main();