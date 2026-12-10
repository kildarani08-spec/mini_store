import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../../lib/api";
import { formatPrice } from "../../lib/format";
import { statusLabel, formatDate } from "../../components/OrderDetailsView";

// "2026-12-04" → "Fri 4"
function dayLabel(day: string) {
  const date = new Date(day + "T00:00:00");
  return date.toLocaleDateString("en-IN", { weekday: "short", day: "numeric" });
}

export default function AdminDashboardPage() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const result = await apiRequest("/admin/dashboard");
      setData(result);
      setError("");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(function () {
    load();
  }, []);

  if (error !== "" && data === null) {
    return <div className="form-error">{error}</div>;
  }
  if (data === null) {
    return <div className="panel"><div className="skeleton skeleton-line" /><div className="skeleton skeleton-line short" /></div>;
  }

  // Tallest bar = highest revenue day
  let maxRevenue = 0;
  for (let i = 0; i < data.last7Days.length; i++) {
    if (data.last7Days[i].revenue > maxRevenue) {
      maxRevenue = data.last7Days[i].revenue;
    }
  }

  const bars = [];
  for (let i = 0; i < data.last7Days.length; i++) {
    const day = data.last7Days[i];
    let heightPercent = 0;
    if (maxRevenue > 0) {
      heightPercent = Math.round((day.revenue / maxRevenue) * 100);
    }
    bars.push(
      <div key={day.day} className="chart-col" title={formatPrice(day.revenue) + " · " + day.orders + " orders"}>
        <div className="chart-value">{day.orders > 0 && formatPrice(day.revenue)}</div>
        <div className="chart-bar-track">
          <div className="chart-bar" style={{ height: heightPercent + "%" }} />
        </div>
        <div className="chart-label">{dayLabel(day.day)}</div>
      </div>
    );
  }

  return (
    <div className="admin-page">
      <div className="page-head">
        <h1>Dashboard</h1>
        <button className="button small" onClick={load} disabled={loading}>
          {loading && "Refreshing…"}
          {loading === false && "Refresh"}
        </button>
      </div>

      {/* Stat cards */}
      <div className="stat-grid">
        <div className="panel stat-card">
          <span className="stat-label">Today's sales</span>
          <strong className="stat-value">{formatPrice(data.today.revenue)}</strong>
          <span className="muted small-text">{data.today.orders} paid orders</span>
        </div>
        <div className="panel stat-card">
          <span className="stat-label">Last 7 days</span>
          <strong className="stat-value">{formatPrice(data.week.revenue)}</strong>
          <span className="muted small-text">{data.week.orders} paid orders</span>
        </div>
        <Link to="/admin/orders?status=PAID" className="panel stat-card stat-link">
          <span className="stat-label">To ship</span>
          <strong className="stat-value">{data.toShip}</strong>
          <span className="muted small-text">Paid, waiting to ship →</span>
        </Link>
        <Link to="/admin/orders?status=PENDING" className="panel stat-card stat-link">
          <span className="stat-label">Awaiting payment</span>
          <strong className="stat-value">{data.pendingPayment}</strong>
          <span className="muted small-text">Expire after 15 min →</span>
        </Link>
      </div>

      {/* 7-day chart */}
      <div className="panel">
        <div className="panel-title">Sales, last 7 days</div>
        <div className="chart">{bars}</div>
      </div>

      <div className="admin-two-col">
        {/* Recent orders */}
        <div className="panel">
          <div className="panel-head">
            <div className="panel-title">Recent orders</div>
            <Link to="/admin/orders" className="small-text">View all</Link>
          </div>
          {data.recentOrders.length === 0 && <p className="muted">No orders yet.</p>}
          {data.recentOrders.length > 0 && (
            <table className="admin-table">
              <thead>
                <tr><th>Order</th><th>Customer</th><th>Status</th><th className="num">Total</th></tr>
              </thead>
              <tbody>
                {data.recentOrders.map(function (order: any) {
                  return (
                    <tr key={order.orderNumber}>
                      <td>
                        <Link to={"/admin/orders/" + order.orderNumber}>{order.orderNumber}</Link>
                        <div className="muted small-text">{formatDate(order.placedAt)}</div>
                      </td>
                      <td>{order.customerName}</td>
                      <td><span className={"status-badge status-" + order.status.toLowerCase()}>{statusLabel(order.status)}</span></td>
                      <td className="num">{formatPrice(order.total)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Low stock */}
        <div className="panel">
          <div className="panel-title">Low stock (≤ {data.lowStockLimit})</div>
          {data.lowStock.length === 0 && <p className="muted">All variants are well stocked. 👍</p>}
          {data.lowStock.length > 0 && (
            <table className="admin-table">
              <thead>
                <tr><th>Product</th><th>Variant</th><th className="num">Stock</th></tr>
              </thead>
              <tbody>
                {data.lowStock.map(function (item: any) {
                  let stockClass = "num";
                  if (item.stock === 0) {
                    stockClass = "num out-of-stock";
                  }
                  return (
                    <tr key={item.variantId}>
                      <td>{item.name}<div className="muted small-text">{item.sku}</div></td>
                      <td>{item.color} · {item.size}</td>
                      <td className={stockClass}>
                        {item.stock === 0 && "Out"}
                        {item.stock > 0 && item.stock}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}