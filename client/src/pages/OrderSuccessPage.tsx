import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiRequest } from "../lib/api";
import { formatPrice } from "../lib/format";
import { getSocket } from "../lib/socket";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";

const POLL_MS = 4000;
const MAX_POLLS = 30;          // 30 × 4s = 2 minutes

const STATUS_VIEW: Record<string, { icon: string; title: string; text: string }> = {
  PENDING: { icon: "⏳", title: "Confirming your payment…", text: "This usually takes a few seconds. Please keep this page open." },
  PAID: { icon: "✅", title: "Order confirmed!", text: "Thank you! We've emailed your order confirmation." },
  SHIPPED: { icon: "🚚", title: "Your order is on the way", text: "It has been handed to our delivery partner." },
  DELIVERED: { icon: "📦", title: "Delivered", text: "Enjoy your purchase!" },
  CANCELLED: { icon: "❌", title: "This order was cancelled", text: "If money was deducted, it will be refunded to you automatically within 5–7 working days." },
  REFUNDED: { icon: "↩️", title: "Refunded", text: "Your refund has been started and will reach you in 5–7 working days." }
};

// Cart is emptied once the order is paid (or later)
const PAID_STATUSES = ["PAID", "SHIPPED", "DELIVERED"];

export default function OrderSuccessPage() {
  const params = useParams();
  const orderNumber = String(params.orderNumber);
  const cartInfo = useCart();
  const auth = useAuth();
  const email = sessionStorage.getItem("lastOrderEmail");

  // Logged in = AuthContext has a user (cookie login), NOT localStorage
  let isLoggedIn = false;
  if (auth.user !== null) {
    isLoggedIn = true;
  }

  const [order, setOrder] = useState<any>(null);
  const [error, setError] = useState("");
  const pollCount = useRef(0);
  const cartRefreshed = useRef(false);

  async function fetchOrder() {
    try {
      let data = null;
      if (isLoggedIn) {
        data = await apiRequest("/orders/" + orderNumber);
      } else if (email !== null) {
        data = await apiRequest("/orders/track", { method: "POST", body: { orderNumber: orderNumber, email: email } });
      } else {
        setError("Use the Track order page with your email to see this order.");
        return;
      }
      setError("");
      setOrder(data);
    } catch (err: any) {
      setError(err.message);
    }
  }

  // 1. Load once (AFTER the login check finishes) + listen for live updates
  useEffect(function () {
    if (auth.checking) {
      return; // still asking /auth/me → don't guess guest yet
    }

    fetchOrder();

    const socket = getSocket();
    socket.emit("order:subscribe", { orderNumber: orderNumber, email: email }, function () {
      // the ack is not needed here; we load the order over HTTP
    });

    function onStatus(event: any) {
      if (event.orderNumber === orderNumber) {
        fetchOrder();                             // re-read the full order (DB = source of truth)
      }
    }
    socket.on("order:status", onStatus);

    return function () {
      socket.off("order:status", onStatus);
      socket.emit("order:unsubscribe", { orderNumber: orderNumber });
    };
  }, [orderNumber, auth.checking, isLoggedIn]);

  // 2. Backup polling while PENDING (sockets can drop)
  let status = "";
  if (order !== null) {
    status = order.status;
  }

  useEffect(function () {
    if (status !== "PENDING") {
      return;
    }
    const timer = setInterval(function () {
      pollCount.current = pollCount.current + 1;
      if (pollCount.current > MAX_POLLS) {
        clearInterval(timer);
        return;
      }
      fetchOrder();
    }, POLL_MS);
    return function () {
      clearInterval(timer);
    };
  }, [status]);

  // 3. Once paid, the backend has emptied the cart → reload cart (items + count)
  useEffect(function () {
    if (PAID_STATUSES.includes(status) && cartRefreshed.current === false) {
      cartRefreshed.current = true;
      cartInfo.refreshCart();
    }
  }, [status]);

  if (error !== "") {
    return (
      <div className="empty-state">
        <div className="empty-icon">📄</div>
        <h3>Order {orderNumber}</h3>
        <p className="muted">{error}</p>
        <Link to="/track" className="button primary">Track order</Link>
      </div>
    );
  }
  if (order === null) {
    return <div className="panel"><div className="skeleton skeleton-line" /><div className="skeleton skeleton-line short" /></div>;
  }

  let view = STATUS_VIEW[order.status];
  if (view === undefined) {
    view = { icon: "📄", title: order.status, text: "" };
  }

  const shippingToPay = Number(order.shippingFee) - Number(order.shippingDiscount);
  let shippingText = formatPrice(shippingToPay);
  if (shippingToPay === 0) {
    shippingText = "Free";
  }

  let paymentText = "";
  if (order.payment !== null) {
    paymentText = "Payment: " + order.payment.status;
    if (order.payment.method !== null) {
      paymentText = paymentText + " · " + order.payment.method;
    }
  }

  return (
    <div className="success-page">
      <div className={"panel status-card status-" + order.status.toLowerCase()}>
        <div className="status-icon">{view.icon}</div>
        <h1>{view.title}</h1>
        <p className="muted">{view.text}</p>
        <div className="order-number">Order number <strong>{order.orderNumber}</strong></div>
        {order.status === "PENDING" && <div className="spinner" />}
      </div>

      <div className="cart-layout">
        <div className="panel">
          <div className="panel-title">Items</div>
          {order.items.map(function (item: any, index: number) {
            return (
              <div key={index} className="summary-row">
                <span>{item.name} · {item.color} · {item.size} × {item.quantity}</span>
                <span>{formatPrice(item.lineTotal)}</span>
              </div>
            );
          })}
          <div className="panel-title" style={{ marginTop: 20 }}>Delivering to</div>
          <p className="muted">
            {order.shippingAddress.name}, {order.shippingAddress.city}, {order.shippingAddress.state} {order.shippingAddress.pincode}
          </p>
        </div>

        <aside className="cart-side">
          <div className="panel">
            <h3 className="summary-title">Payment</h3>
            <div className="summary-row"><span>Subtotal</span><span>{formatPrice(order.subtotal)}</span></div>
            {Number(order.discount) > 0 && (
              <div className="summary-row discount"><span>Discount</span><span>−{formatPrice(order.discount)}</span></div>
            )}
            <div className="summary-row"><span>Shipping</span><span>{shippingText}</span></div>
            <div className="summary-row total"><span>Total</span><span>{formatPrice(order.total)}</span></div>
            {paymentText !== "" && (
              <div className="muted small-text">{paymentText}</div>
            )}
          </div>
          <Link to="/shop" className="button primary wide">Continue shopping</Link>
        </aside>
      </div>
    </div>
  );
}