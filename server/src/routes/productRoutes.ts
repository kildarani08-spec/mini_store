import express from "express";
import { getProducts, getProductDetail } from "../controllers/productController";

const router = express.Router();

router.get("/", getProducts);           // GET /products
router.get("/:id", getProductDetail);   // GET /products/1

export default router;