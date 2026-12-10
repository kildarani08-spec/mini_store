import express from "express";
import { optionalAuth } from "../middleware/optionalAuth";
import * as cartController from "../controllers/cartController";

const router = express.Router();

// Works for guests AND logged-in users
router.use(optionalAuth);

router.get("/", cartController.getCart);
router.post("/items", cartController.addItem);
router.patch("/items/:id", cartController.updateItem);
router.delete("/items/:id", cartController.removeItem);

export default router;