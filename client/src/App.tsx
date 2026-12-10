import { BrowserRouter, Routes, Route } from "react-router-dom";
import Layout from "./components/Layout";
import PlaceholderPage from "./pages/PlaceHolderPage";
import HomePage from "./pages/HomePage";
import ProductListPage from "./pages/ProductListPage";
import ProductDetailPage from "./pages/ProductDetailPage";
import CollectionPage from "./pages/CollectionPage";
import CartPage from "./pages/CartPage";
import CheckoutPage from "./pages/CheckoutPage";
import OrderSuccessPage from "./pages/OrderSuccessPage";
import { CartProvider } from "./context/CartContext";
import { AuthProvider } from "./context/AuthContext";
import LoginPage from "./pages/LoginPage";
import RequireLogin from "./components/RequireLogin";
import MyOrdersPage from "./pages/MyOrdersPage";
import OrderDetailPage from "./pages/OrderDetailPage";
import TrackOrderPage from "./pages/TrackOrderPage";
import AddressesPage from "./pages/AddressesPage";
import RequireAdmin from "./components/RequireAdmin";
import AdminLayout from "./components/AdminLayout";
import AdminDashboardPage from "./pages/admin/AdminDashboardPage";
import AdminOrdersPage from "./pages/admin/AdminOrdersPage";
import AdminOrderDetailPage from "./pages/admin/AdminOrderDetailPage";
import AdminProductsPage from "./pages/admin/AdminProductsPage";
import AdminProductEditPage from "./pages/admin/AdminProductEditPage";
import AdminCustomersPage from "./pages/admin/AdminCustomersPage";
import AdminCustomerDetailPage from "./pages/admin/AdminCustomerDetailPage";
import AdminDiscountsPage from "./pages/admin/AdminDiscountsPage";
import AdminDiscountEditPage from "./pages/admin/AdminDiscountEditPage";
import AdminContentPage from "./pages/admin/AdminContentPage";
import AdminBannerEditPage from "./pages/admin/AdminBannerEditPage";
import AdminCollectionsPage from "./pages/admin/AdminCollectionsPage";
import AdminCollectionEditPage from "./pages/admin/AdminCollectionEditPage";
import AdminReviewsPage from "./pages/admin/AdminReviewsPage";
import AdminSettingsPage from "./pages/admin/AdminSettingsPage";
import SearchPage from "./pages/SearchPage";
export default function App() {
  return (
    <CartProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* ---------- Shop (header + footer) ---------- */}
            <Route element={<Layout />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/shop" element={<ProductListPage />} />
              <Route path="/collections/:slug" element={<CollectionPage />} />
              <Route path="/products/:id" element={<ProductDetailPage />} />
              <Route path="/search" element={<SearchPage />} />
              <Route path="/cart" element={<CartPage />} />
              <Route path="/checkout" element={<CheckoutPage />} />
              <Route path="/order-success/:orderNumber" element={<OrderSuccessPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/orders" element={<RequireLogin><MyOrdersPage /></RequireLogin>} />
              <Route path="/orders/:orderNumber" element={<RequireLogin><OrderDetailPage /></RequireLogin>} />
              <Route path="/track" element={<TrackOrderPage />} />
              <Route path="/account/addresses" element={<RequireLogin><AddressesPage /></RequireLogin>} />
              <Route path="*" element={<PlaceholderPage title="Page not found" />} />
            </Route>

            {/* ---------- Admin (sidebar layout, super_admin only) ---------- */}
            <Route path="/admin" element={<RequireAdmin><AdminLayout /></RequireAdmin>}>
              <Route path="settings" element={<AdminSettingsPage />} />
              <Route path="reviews" element={<AdminReviewsPage />} />
              <Route path="content/collections" element={<AdminCollectionsPage />} />
              <Route path="content/collections/:id" element={<AdminCollectionEditPage />} />
              <Route path="content" element={<AdminContentPage />} />
              <Route path="content/banners/:id" element={<AdminBannerEditPage />} />
              <Route path="discounts" element={<AdminDiscountsPage />} />
              <Route path="discounts/:id" element={<AdminDiscountEditPage />} />
              <Route path="customers" element={<AdminCustomersPage />} />
              <Route path="customers/:id" element={<AdminCustomerDetailPage />} />
              <Route index element={<AdminDashboardPage />} />
              <Route path="orders" element={<AdminOrdersPage />} />
              <Route path="orders/:orderNumber" element={<AdminOrderDetailPage />} />
              <Route path="products" element={<AdminProductsPage />} />
              <Route path="products/:id" element={<AdminProductEditPage />} />
              <Route path="*" element={<PlaceholderPage title="Coming next" />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </CartProvider>
  );
}