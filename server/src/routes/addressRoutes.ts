import express from "express";
import requireAuth from "../middleware/auth";
import * as addressController from "../controllers/addressController";

const router = express.Router();

// Saved addresses are for logged-in users only
router.use(requireAuth);

router.get("/", addressController.listAddresses);
router.post("/", addressController.createAddress);
router.patch("/:id", addressController.updateAddress);
router.delete("/:id", addressController.deleteAddress);
router.post("/:id/default", addressController.setDefaultAddress);

export default router;