import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiRequest } from "../../lib/api";
import { formatPrice } from "../../lib/format";
import { formatDate, statusLabel } from "../../components/OrderDetailsView";

export default function AdminCustomerDetailPage() {
  const params = useParams();
  const [customer, setCustomer] = useState<any>(null);
  const [error, setError] = useState("");

  useEffect(function () {
    setCustomer(null);
    apiRequest("/admin/customers/" + params.id)
      .then(function (data) {
        setCustomer(data);
        setError("");
      })
      .catch(function (err) {
        setError(err.message);
      });
  }, [params.id]);

  if (error !== "") {
    return (
      <div className="admin-page">
        <Link to="/admin/customers" className="back-link">← Customers</Link>
        <div className="form-error">{error}</div>
      </div>
    );
  }
  if (customer === null) {
    return <div className="panel"><div className="skeleton skeleton-line" /><div className="skeleton skeleton-line short" /></div>;
  }

  let phone = "—";
  if (customer.phone !== null && customer.phone !== "") {
    phone = customer.phone;
  }

  return (
    <div className="admin-page">
      <Link to="/admin/customers" className="back-link">← Customers</Link>

      <div className="page-head">
        <div>
          <h1>{customer.name}</h1>
          <div className="muted">{customer.email} · {phone} · Joined {formatDate(customer.joinedAt)}</div>
        </div>
        {customer.role === "super_admin" && <span className="status-badge badge-hidden">Admin</span>}
      </div>

      <div className="stat-grid">
        <div className="panel stat-card">
          <span className="stat-label">Orders</span>
          <strong className="stat-value">{customer.stats.orderCount}</strong>
          <span className="muted small-text">paid, shipped or delivered</span>
        </div>
        <div className="panel stat-card">
          <span className="stat-label">Total spent</span>
          <strong className="stat-value">{formatPrice(customer.stats.totalSpent)}</strong>
        </div>
        <div className="panel stat-card">
          <span className="stat-label">Average order</span>
          <strong className="stat-value">{formatPrice(customer.stats.averageOrder)}</strong>
        </div>
        <div className="panel stat-card">
          <span className="stat-label">Last order</span>
          <strong className="stat-value small-value">
            {customer.stats.lastOrderAt !== null && formatDate(customer.stats.lastOrderAt)}
            {customer.stats.lastOrderAt === null && "—"}
          </strong>
        </div>
      </div>

      <div className="admin-two-col">
        <div className="panel">
          <div className="panel-title">Orders</div>
          {customer.orders.length === 0 && <p className="muted">No orders yet.</p>}
          {customer.orders.length > 0 && (
            <table className="admin-table">
              <thead>
                <tr><th>Order</th><th>Date</th><th>Status</th><th className="num">Total</th></tr>
              </thead>
              <tbody>
                {customer.orders.map(function (order: any) {
                  let itemText = order.itemCount + " items";
                  if (order.itemCount === 1) {
                    itemText = "1 item";
                  }
                  return (
                    <tr key={order.orderNumber}>
                      <td>
                        <Link to={"/admin/orders/" + order.orderNumber}>{order.orderNumber}</Link>
                        <div className="muted small-text">{itemText}</div>
                      </td>
                      <td>{formatDate(order.placedAt)}</td>
                      <td><span className={"status-badge status-" + order.status.toLowerCase()}>{statusLabel(order.status)}</span></td>
                      <td className="num">{formatPrice(order.total)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="panel">
          <div className="panel-title">Saved addresses</div>
          {customer.addresses.length === 0 && <p className="muted">No saved addresses.</p>}
          {customer.addresses.map(function (address: any) {
            let line = address.line1;
            if (address.line2 !== null && address.line2 !== "") {
              line = line + ", " + address.line2;
            }
            return (
              <div key={address.id} className="admin-address">
                {address.isDefault && <span className="default-badge">Default</span>}
                <p className="address-block">
                  <strong>{address.name}</strong><br />
                  {line}<br />
                  {address.city}, {address.state} {address.pincode}<br />
                  Phone: {address.phone}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}