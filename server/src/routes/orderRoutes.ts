import express from "express";
import { optionalAuth } from "../middleware/optionalAuth";
import * as orderController from "../controllers/orderController";
import { blockStaffOrders } from "../middleware/blockStaffOrders";
const router = express.Router();

// Guests AND logged-in users
router.use(optionalAuth);

router.post("/", orderController.placeOrder);   // POST /orders
router.get("/", orderController.getMyOrders);               // GET  /orders
router.post("/track", orderController.trackOrder);          // POST /orders/track
router.get("/:orderNumber", orderController.getOrderDetail); // GET  /orders/MS-XXXXXXXX
router.post("/", blockStaffOrders, orderController.placeOrder);   // POST /orders

export default router;