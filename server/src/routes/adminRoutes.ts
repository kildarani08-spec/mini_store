import express from "express";
import requireAuth from "../middleware/auth";
import { requireRole } from "../middleware/requireRole";
import * as adminController from "../controllers/adminController";
import * as adminOrderController from "../controllers/adminOrderController";
import * as adminPromoController from "../controllers/adminPromoController";
import * as reviewController from "../controllers/reviewController";
import * as adminDashboardController from "../controllers/adminDashboardController";
import * as adminProductController from "../controllers/adminProductController";
import * as adminCustomerController from "../controllers/adminCustomerController";
import * as adminBannerController from "../controllers/adminBannerController";
import * as adminCollectionController from "../controllers/adminCollectionController";
import * as adminReviewController from "../controllers/adminReviewController";
import * as adminSettingsController from "../controllers/adminSettingsController";
const router = express.Router();

// Every admin route: logged in + super_admin
router.use(requireAuth);    
router.use(requireRole("super_admin"));



router.patch("/settings/page-size", adminController.setPageSize);
router.post("/filters", adminController.createFilter);
router.patch("/filters/:id", adminController.updateFilter);
router.post("/sorts", adminController.createSort);
router.patch("/sorts/:id", adminController.updateSort);
router.post("/cache/clear", adminController.clearCache);
router.get("/dashboard", adminDashboardController.getDashboard);
router.get("/orders", adminOrderController.listOrders);
router.get("/orders/:orderNumber", adminOrderController.getOrder);
router.post("/orders/:orderNumber/ship", adminOrderController.shipOrder);
router.post("/orders/:orderNumber/deliver", adminOrderController.deliverOrder);
router.post("/orders/:orderNumber/cancel", adminOrderController.cancelOrder);
router.post("/orders/:orderNumber/refund", adminOrderController.refundOrder);


router.get("/promos",adminPromoController.listPromos);
router.post("/promos", adminPromoController.createPromo);
router.patch("/promos/:id", adminPromoController.updatePromo);
router.get("/promos/:id/redemptions", adminPromoController.listRedemptions);
router.post("/promos/toggle", adminPromoController.togglePromos);
router.patch("/settings/shipping-fee", adminPromoController.setShippingFee);

router.get("/reviews", adminReviewController.listReviews);
router.post("/reviews/:reviewId/approve", reviewController.approveReview);
router.post("/reviews/:reviewId/reject", reviewController.rejectReview);

router.get("/categories", adminProductController.listCategories);
router.get("/products", adminProductController.listProducts);
router.post("/products", adminProductController.createProduct);
router.get("/products/:id", adminProductController.getProduct);
router.patch("/products/:id", adminProductController.updateProduct);
router.post("/products/:id/variants", adminProductController.addVariant);
router.patch("/products/:id/variants/:variantId", adminProductController.updateVariant);
router.delete("/products/:id/variants/:variantId", adminProductController.deleteVariant);
router.post("/products/:id/images", adminProductController.uploadImage);
router.post("/products/:id/images/:imageId/first", adminProductController.makeImageFirst);
router.post("/ai/product-description", adminProductController.aiProductDescription);
router.delete("/products/:id/images/:imageId", adminProductController.deleteImage);

router.get("/customers", adminCustomerController.listCustomers);
router.get("/customers/:id", adminCustomerController.getCustomer);

router.get("/banners", adminBannerController.listBanners);
router.post("/banners", adminBannerController.createBanner);
router.get("/banners/:id", adminBannerController.getBanner);
router.patch("/banners/:id", adminBannerController.updateBanner);
router.delete("/banners/:id", adminBannerController.deleteBanner);
router.post("/banners/:id/image", adminBannerController.uploadBannerImage);

router.get("/collection-categories", adminCollectionController.listCategories);
router.get("/collections", adminCollectionController.listCollections);
router.post("/collections", adminCollectionController.createCollection);
router.get("/collections/:id", adminCollectionController.getCollection);
router.patch("/collections/:id", adminCollectionController.updateCollection);
router.delete("/collections/:id", adminCollectionController.deleteCollection);
router.post("/collections/:id/products", adminCollectionController.addProduct);
router.delete("/collections/:id/products/:productId", adminCollectionController.removeProduct);
router.put("/collections/:id/products/order", adminCollectionController.reorderProducts);

router.get("/settings", adminSettingsController.getSettings);
router.patch("/settings", adminSettingsController.updateSettings);
export default router;