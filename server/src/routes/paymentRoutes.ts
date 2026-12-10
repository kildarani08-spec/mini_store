import express from "express";
import { optionalAuth } from "../middleware/optionalAuth";
import * as paymentController from "../controllers/paymentController";

const router = express.Router();

router.post("/create", optionalAuth, paymentController.createPayment);
router.post("/verify", paymentController.verifyPayment);
router.post("/webhook", paymentController.handleWebhook);   // NO login: Razorpay calls this

export default router;