import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../lib/api";
import { formatPrice } from "../lib/format";
import { statusLabel, formatDate } from "../components/OrderDetailsView";

export default function MyOrdersPage() {
  const [orders, setOrders] = useState<any[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  // First page
  useEffect(function () {
    const controller = new AbortController();

    async function loadFirst() {
      try {
        const data = await apiRequest("/orders", { signal: controller.signal });
        setOrders(data.orders);
        setNextCursor(data.nextCursor);
        setHasMore(data.hasMore);
      } catch (err: any) {
        if (controller.signal.aborted === false) {
          setError(err.message);
        }
      } finally {
        if (controller.signal.aborted === false) {
          setLoading(false);
        }
      }
    }
    loadFirst();

    return function () {
      controller.abort();
    };
  }, []);

  // Next pages
  async function loadMore() {
    if (nextCursor === null || loadingMore) {
      return;
    }
    setLoadingMore(true);
    try {
      const data = await apiRequest("/orders?cursor=" + encodeURIComponent(nextCursor));
      const combined = orders.slice();
      for (let i = 0; i < data.orders.length; i++) {
        combined.push(data.orders[i]);
      }
      setOrders(combined);
      setNextCursor(data.nextCursor);
      setHasMore(data.hasMore);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoadingMore(false);
    }
  }

  if (loading) {
    return (
      <div className="orders-page">
        <h1>My orders</h1>
        <div className="panel"><div className="skeleton skeleton-line" /><div className="skeleton skeleton-line short" /></div>
        <div className="panel"><div className="skeleton skeleton-line" /><div className="skeleton skeleton-line short" /></div>
      </div>
    );
  }

  if (error !== "" && orders.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-icon">⚠️</div>
        <h3>Couldn't load your orders</h3>
        <p className="muted">{error}</p>
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-icon">🛍️</div>
        <h3>No orders yet</h3>
        <p className="muted">When you place an order, it will show up here.</p>
        <Link to="/shop" className="button primary">Start shopping</Link>
      </div>
    );
  }

  return (
    <div className="orders-page">
      <h1>My orders</h1>

      <div className="order-list">
        {orders.map(function (order: any) {
          let itemText = order.itemCount + " items";
          if (order.itemCount === 1) {
            itemText = "1 item";
          }
          return (
            <Link key={order.orderNumber} to={"/orders/" + order.orderNumber} className="panel order-card">
              <div>
                <div className="order-card-number">{order.orderNumber}</div>
                <div className="muted small-text">{formatDate(order.placedAt)} · {itemText}</div>
              </div>
              <div className="order-card-right">
                <span className={"status-badge status-" + order.status.toLowerCase()}>{statusLabel(order.status)}</span>
                <strong>{formatPrice(order.total)}</strong>
              </div>
            </Link>
          );
        })}
      </div>

      {hasMore && (
        <button className="button wide" onClick={loadMore} disabled={loadingMore}>
          {loadingMore && "Loading…"}
          {loadingMore === false && "Load more orders"}
        </button>
      )}
      {error !== "" && <p className="field-error">{error}</p>}
    </div>
  );
}       