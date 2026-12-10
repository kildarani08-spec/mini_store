import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { apiRequest } from "../../lib/api";
import { formatPrice } from "../../lib/format";
import { statusLabel } from "../../components/OrderDetailsView";

// Each tab = which filter it sends to the server
const TABS = [
  { key: "all", label: "All", status: "", needsRefund: false },
  { key: "PAID", label: "To ship", status: "PAID", needsRefund: false },
  { key: "SHIPPED", label: "Shipped", status: "SHIPPED", needsRefund: false },
  { key: "DELIVERED", label: "Delivered", status: "DELIVERED", needsRefund: false },
  { key: "PENDING", label: "Awaiting payment", status: "PENDING", needsRefund: false },
  { key: "CANCELLED", label: "Cancelled", status: "CANCELLED", needsRefund: false },
  { key: "REFUNDED", label: "Refunded", status: "REFUNDED", needsRefund: false },
  { key: "refund", label: "Needs refund", status: "", needsRefund: true }
];

// "2026-12-04T13:54:06Z" → "4 Dec, 7:24 pm"
export function formatDateTime(value: string) {
  const date = new Date(value);
  return date.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export default function AdminOrdersPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Read the filter from the URL (so /admin/orders?status=PAID works from the dashboard)
  let status = searchParams.get("status");
  if (status === null) {
    status = "";
  }
  const needsRefund = searchParams.get("needsRefund") === "true";

  let activeTab = "all";
  if (needsRefund) {
    activeTab = "refund";
  } else if (status !== "") {
    activeTab = status;
  }

  const [orders, setOrders] = useState<any[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  function buildPath(cursor: string | null) {
    const parts = ["limit=20"];
    if (status !== "") {
      parts.push("status=" + status);
    }
    if (needsRefund) {
      parts.push("needsRefund=true");
    }
    if (cursor !== null) {
      parts.push("cursor=" + encodeURIComponent(cursor));
    }
    return "/admin/orders?" + parts.join("&");
  }

  // First page (again whenever the tab changes)
  useEffect(function () {
    const controller = new AbortController();
    setLoading(true);
    setError("");

    async function loadFirst() {
      try {
        const data = await apiRequest(buildPath(null), { signal: controller.signal });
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
  }, [status, needsRefund]);

  async function loadMore() {
    if (nextCursor === null || loadingMore) {
      return;
    }
    setLoadingMore(true);
    try {
      const data = await apiRequest(buildPath(nextCursor));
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

  function selectTab(tab: any) {
    const next: Record<string, string> = {};
    if (tab.status !== "") {
      next.status = tab.status;
    }
    if (tab.needsRefund) {
      next.needsRefund = "true";
    }
    setSearchParams(next);
  }

  return (
    <div className="admin-page">
      <div className="page-head">
        <h1>Orders</h1>
      </div>

      <div className="admin-tabs">
        {TABS.map(function (tab) {
          let className = "admin-tab";
          if (tab.key === activeTab) {
            className = className + " active";
          }
          return (
            <button key={tab.key} type="button" className={className} onClick={function () { selectTab(tab); }}>
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="panel">
        {error !== "" && <div className="form-error">{error}</div>}

        {loading && (
          <div><div className="skeleton skeleton-line" /><div className="skeleton skeleton-line" /><div className="skeleton skeleton-line short" /></div>
        )}

        {loading === false && orders.length === 0 && error === "" && (
          <p className="muted">No orders here.</p>
        )}

        {loading === false && orders.length > 0 && (
          <table className="admin-table clickable">
            <thead>
              <tr><th>Order</th><th>Date</th><th>Customer</th><th>Status</th><th className="num">Total</th></tr>
            </thead>
            <tbody>
              {orders.map(function (order: any) {
                return (
                  <tr key={order.orderNumber} onClick={function () { navigate("/admin/orders/" + order.orderNumber); }}>
                    <td><Link to={"/admin/orders/" + order.orderNumber}>{order.orderNumber}</Link></td>
                    <td>{formatDateTime(order.placedAt)}</td>
                    <td>{order.customerEmail}</td>
                    <td><span className={"status-badge status-" + order.status.toLowerCase()}>{statusLabel(order.status)}</span></td>
                    <td className="num">{formatPrice(order.total)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {hasMore && (
          <button type="button" className="button wide" onClick={loadMore} disabled={loadingMore} style={{ marginTop: 16 }}>
            {loadingMore && "Loading…"}
            {loadingMore === false && "Load more"}
          </button>
        )}
      </div>
    </div>
  );
}