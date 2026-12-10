import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiRequest } from "../lib/api";
import { formatPrice, imageUrl } from "../lib/format";
import { useCart } from "../context/CartContext";
import OrderSummary from "../components/OrderSummary";

const MAX_QTY = 10;

function readSavedCode() {
  const saved = sessionStorage.getItem("promoCode");
  if (saved === null) {
    return "";
  }
  return saved;
}

export default function CartPage() {
  const navigate = useNavigate();
  const cartInfo = useCart();

  let items: any[] = [];
  let warnings: any[] = [];
  if (cartInfo.cart !== null && cartInfo.cart !== undefined) {
    items = cartInfo.cart.items;
    if (cartInfo.cart.warnings !== undefined) {
      warnings = cartInfo.cart.warnings;
    }
  }

  const [prices, setPrices] = useState<any>(null);
  const [priceLoading, setPriceLoading] = useState(false);
  const [promoInput, setPromoInput] = useState(readSavedCode());
  const [appliedCode, setAppliedCode] = useState(readSavedCode());
  const [promoMessage, setPromoMessage] = useState("");
  const [busyItemId, setBusyItemId] = useState<number | null>(null);
  const [error, setError] = useState("");

  // Ask the promo engine for the real prices (auto offers + optional code)
  async function loadPrices(code: string) {
    if (items.length === 0) {
      setPrices(null);
      return null;
    }
    setPriceLoading(true);
    try {
      const body: Record<string, string> = {};
      if (code !== "") {
        body.code = code;
      }
      const data = await apiRequest("/promos/preview", { method: "POST", body: body });
      setPrices(data.prices);
      if (data.promosUnavailable === true) {
        setPromoMessage(data.message);
      } else if (code !== "" && data.prices.codeMessage !== null) {
        setPromoMessage(data.prices.codeMessage);
      }
      return data;
    } catch (err: any) {
      setPromoMessage(err.message);
      return null;
    } finally {
      setPriceLoading(false);
    }
  }

  // Re-price whenever the cart changes
  useEffect(function () {
    loadPrices(appliedCode);
  }, [cartInfo.cart]);

  async function applyCode() {
    const code = promoInput.trim().toUpperCase();
    if (code === "") {
      return;
    }
    const data = await loadPrices(code);
    if (data !== null && data.prices.codeApplied === true) {
      setAppliedCode(code);
      sessionStorage.setItem("promoCode", code);      // carried to checkout
    } else {
      setAppliedCode("");
      sessionStorage.removeItem("promoCode");
    }
  }

  function removeCode() {
    setAppliedCode("");
    setPromoInput("");
    setPromoMessage("");
    sessionStorage.removeItem("promoCode");
    loadPrices("");
  }

  async function changeQuantity(item: any, quantity: number) {
    if (quantity < 1 || quantity > MAX_QTY) {
      return;
    }
    setBusyItemId(item.id);
    setError("");
    try {
      await apiRequest("/cart/items/" + item.id, { method: "PATCH", body: { quantity: quantity } });
      await cartInfo.refreshCart();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyItemId(null);
    }
  }

  async function removeItem(item: any) {
    setBusyItemId(item.id);
    setError("");
    try {
      await apiRequest("/cart/items/" + item.id, { method: "DELETE" });
      await cartInfo.refreshCart();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyItemId(null);
    }
  }

  // Any unavailable item blocks checkout
  let hasUnavailable = false;
  for (let i = 0; i < items.length; i++) {
    if (items[i].available === false) {
      hasUnavailable = true;
    }
  }

  if (items.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-icon">🛍️</div>
        <h3>Your cart is empty</h3>
        <p className="muted">Find something you love.</p>
        <Link to="/shop" className="button primary">Start shopping</Link>
      </div>
    );
  }

  return (
    <div>
      <div className="breadcrumb"><Link to="/">Home</Link> / Cart</div>
      <h1 className="page-title" style={{ marginBottom: 20 }}>Your cart ({cartInfo.itemCount})</h1>

      {error !== "" && <p className="error">{error}</p>}
      {warnings.map(function (warning, index) {
        return <p key={index} className="warning">{String(warning)}</p>;
      })}

      <div className="cart-layout">
        <div className="panel cart-items">
          {items.map(function (item) {
            const busy = busyItemId === item.id;
            return (
              <div key={item.id} className="cart-item">
                <Link to={"/products/" + item.productId}>
                  <img src={imageUrl(item.imageUrl)} alt={item.name} />
                </Link>
                <div>
                  <Link to={"/products/" + item.productId} className="product-name">{item.name}</Link>
                  <div className="muted small-text">{item.color} · Size {item.size} · SKU {item.sku}</div>
                  {item.available === false && <div className="error small-text">No longer available</div>}
                  <div className="cart-item-actions">
                    <div className="qty">
                      <button disabled={busy} onClick={function () { changeQuantity(item, item.quantity - 1); }}>−</button>
                      <span>{item.quantity}</span>
                      <button disabled={busy} onClick={function () { changeQuantity(item, item.quantity + 1); }}>+</button>
                    </div>
                    <button className="link-button" disabled={busy} onClick={function () { removeItem(item); }}>Remove</button>
                  </div>
                </div>
                <div className="cart-item-price">
                  <div className="product-price">{formatPrice(item.lineTotal)}</div>
                  <div className="muted small-text">{formatPrice(item.price)} each</div>
                </div>
              </div>
            );
          })}
        </div>

        <aside className="cart-side">
          <div className="panel">
            <div className="panel-title">Promo code</div>
            {appliedCode === "" && (
              <div className="promo-row">
                <input className="input" placeholder="Enter code" value={promoInput}
                  onChange={function (e) { setPromoInput(e.target.value); }} />
                <button className="button secondary" onClick={applyCode}>Apply</button>
              </div>
            )}
            {appliedCode !== "" && (
              <div className="promo-row">
                <span className="fit-chip">{appliedCode} applied</span>
                <button className="link-button" onClick={removeCode}>Remove</button>
              </div>
            )}
            {promoMessage !== "" && <p className="small-text muted">{promoMessage}</p>}
          </div>

          <OrderSummary prices={prices} loading={priceLoading} />

          <button className="button primary wide" disabled={hasUnavailable}
            onClick={function () { navigate("/checkout"); }}>
            Proceed to checkout
          </button>
          <div className="trust-row"><span>🔒 Secure checkout with Razorpay</span></div>
        </aside>
      </div>
    </div>
  );
}