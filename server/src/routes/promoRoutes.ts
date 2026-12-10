import express from "express";
import { optionalAuth } from "../middleware/optionalAuth";
import * as promoController from "../controllers/promoController";

const router = express.Router();

router.post("/preview", optionalAuth, promoController.previewCart);   // POST /promos/preview

export default router;