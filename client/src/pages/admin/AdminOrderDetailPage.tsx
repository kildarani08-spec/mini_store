import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiRequest } from "../../lib/api";
import { formatPrice } from "../../lib/format";
import { statusLabel } from "../../components/OrderDetailsView";
import { formatDateTime } from "./AdminOrdersPage";

const CARRIERS = ["Delhivery", "Blue Dart", "DTDC", "India Post", "Ekart", "Other"];

// History rows may name their fields differently → read safely
function historyStatus(row: any) {
  if (row.to_status !== undefined) {
    return row.to_status;
  }
  if (row.new_status !== undefined) {
    return row.new_status;
  }
  return row.status;
}

function historyTime(row: any) {
  if (row.changed_at !== undefined) {
    return row.changed_at;
  }
  if (row.changedAt !== undefined) {
    return row.changedAt;
  }
  return row.created_at;
}

export default function AdminOrderDetailPage() {
  const params = useParams();
  const orderNumber = String(params.orderNumber);

  const [order, setOrder] = useState<any>(null);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);

  // Action form
  const [mode, setMode] = useState("");            // "" | ship | deliver | cancel | refund
  const [carrier, setCarrier] = useState("Delhivery");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [note, setNote] = useState("");
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [working, setWorking] = useState(false);
  const [actionError, setActionError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    try {
      const data = await apiRequest("/admin/orders/" + orderNumber);
      setOrder(data);
      setError("");
    } catch (err: any) {
      if (err.status === 404) {
        setNotFound(true);
      } else {
        setError(err.message);
      }
    }
  }

  useEffect(function () {
    load();
  }, [orderNumber]);

  function openAction(action: string) {
    setMode(action);
    setNote("");
    setTrackingNumber("");
    setFormErrors({});
    setActionError("");
    setSuccess("");
  }

  function closeAction() {
    setMode("");
    setActionError("");
  }

  async function runAction() {
    setActionError("");

    // Ship needs carrier + tracking number
    if (mode === "ship") {
      const errors: Record<string, string> = {};
      if (carrier.trim().length < 2) {
        errors.carrier = "Choose a carrier";
      }
      if (trackingNumber.trim().length < 3) {
        errors.trackingNumber = "Enter the tracking number";
      }
      setFormErrors(errors);
      if (Object.keys(errors).length > 0) {
        return;
      }
    }

    const body: Record<string, string> = {};
    if (mode === "ship") {
      body.carrier = carrier.trim();
      body.trackingNumber = trackingNumber.trim();
    }
    if (note.trim() !== "") {
      body.note = note.trim();
    }

    setWorking(true);
    try {
      const data = await apiRequest("/admin/orders/" + orderNumber + "/" + mode, { method: "POST", body: body });
      let message = "Done";
      if (data !== null && typeof data.message === "string") {
        message = data.message;
      }
      setSuccess(message);
      setMode("");
      await load();
    } catch (err: any) {
      setActionError(err.message);
    } finally {
      setWorking(false);
    }
  }

  if (notFound) {
    return (
      <div className="empty-state">
        <h3>Order not found</h3>
        <Link to="/admin/orders" className="button primary">Back to orders</Link>
      </div>
    );
  }
  if (error !== "") {
    return <div className="form-error">{error}</div>;
  }
  if (order === null) {
    return <div className="panel"><div className="skeleton skeleton-line" /><div className="skeleton skeleton-line short" /></div>;
  }

  // Is there a captured payment that hasn't been refunded?
  let refundablePayment = null;
  for (let i = 0; i < order.payments.length; i++) {
    const payment = order.payments[i];
    if (payment.status === "CAPTURED" && payment.refunded_at === null) {
      refundablePayment = payment;
    }
  }

  // Which buttons make sense for this status (the server checks again)
  const canShip = order.status === "PAID";
  const canCancel = order.status === "PAID" || order.status === "PENDING";
  const canDeliver = order.status === "SHIPPED";
  let canRefund = false;
  if (refundablePayment !== null && (order.status === "CANCELLED" || order.status === "DELIVERED")) {
    canRefund = true;
  }

  const address = order.shippingAddress;
  let addressLine = address.line1;
  if (address.line2 !== null && address.line2 !== "") {
    addressLine = addressLine + ", " + address.line2;
  }

  const shippingToPay = Number(order.shippingFee) - Number(order.shippingDiscount);
  let shippingText = formatPrice(shippingToPay);
  if (shippingToPay === 0) {
    shippingText = "Free";
  }

  // GST: old orders (before GST was added) have no tax type
  let hasGst = false;
  if (order.tax !== undefined && order.tax !== null && order.tax.type !== null) {
    hasGst = true;
  }

  // Action panel texts
  let actionTitle = "";
  let actionButton = "";
  let actionDanger = false;
  if (mode === "ship") {
    actionTitle = "Ship this order";
    actionButton = "Mark as shipped";
  } else if (mode === "deliver") {
    actionTitle = "Mark this order as delivered?";
    actionButton = "Yes, mark delivered";
  } else if (mode === "cancel") {
    actionTitle = "Cancel this order? Stock will be returned.";
    actionButton = "Yes, cancel order";
    actionDanger = true;
  } else if (mode === "refund") {
    actionTitle = "Refund " + formatPrice(order.total) + " to the customer?";
    actionButton = "Yes, refund";
    actionDanger = true;
  }
  let confirmClass = "button primary";
  if (actionDanger) {
    confirmClass = "button danger";
  }

  let trackingClass = "";
  if (formErrors.trackingNumber !== undefined) {
    trackingClass = "invalid";
  }

  return (
    <div className="admin-page">
      <Link to="/admin/orders" className="back-link">← Orders</Link>

      {/* Header + actions */}
      <div className="panel">
        <div className="order-head">
          <div>
            <h1 className="order-title">{order.orderNumber}</h1>
            <div className="muted small-text">Placed {formatDateTime(order.placedAt)}</div>
          </div>
          <span className={"status-badge status-" + order.status.toLowerCase()}>{statusLabel(order.status)}</span>
        </div>

        {success !== "" && <div className="form-success">{success}</div>}

        {mode === "" && (
          <div className="admin-actions">
            {canShip && <button className="button primary" onClick={function () { openAction("ship"); }}>Ship order</button>}
            {canDeliver && <button className="button primary" onClick={function () { openAction("deliver"); }}>Mark delivered</button>}
            {canRefund && <button className="button" onClick={function () { openAction("refund"); }}>Refund</button>}
            {canCancel && <button className="button danger-outline" onClick={function () { openAction("cancel"); }}>Cancel order</button>}
            {canShip === false && canDeliver === false && canRefund === false && canCancel === false && (
              <span className="muted small-text">No actions for this order.</span>
            )}
          </div>
        )}

        {mode !== "" && (
          <div className="action-panel">
            <strong>{actionTitle}</strong>

            {mode === "ship" && (
              <div className="field-row">
                <div className="field">
                  <label htmlFor="carrier">Carrier</label>
                  <select id="carrier" value={carrier} onChange={function (e) { setCarrier(e.target.value); }}>
                    {CARRIERS.map(function (name) {
                      return <option key={name} value={name}>{name}</option>;
                    })}
                  </select>
                  {formErrors.carrier !== undefined && <div className="field-error">{formErrors.carrier}</div>}
                </div>
                <div className="field">
                  <label htmlFor="tracking">Tracking number</label>
                  <input
                    id="tracking"
                    value={trackingNumber}
                    className={trackingClass}
                    onChange={function (e) { setTrackingNumber(e.target.value); }}
                  />
                  {formErrors.trackingNumber !== undefined && <div className="field-error">{formErrors.trackingNumber}</div>}
                </div>
              </div>
            )}

            <div className="field">
              <label htmlFor="note">Note (optional, saved in the order history)</label>
              <input id="note" value={note} maxLength={500} onChange={function (e) { setNote(e.target.value); }} />
            </div>

            {actionError !== "" && <div className="form-error">{actionError}</div>}

            <div className="form-actions">
              <button className={confirmClass} onClick={runAction} disabled={working}>
                {working && "Please wait…"}
                {working === false && actionButton}
              </button>
              <button className="button" onClick={closeAction} disabled={working}>Back</button>
            </div>
          </div>
        )}
      </div>

      <div className="admin-two-col">
        {/* Left: items + GST + payment */}
        <div className="admin-page">
          <div className="panel">
            <div className="panel-title">Items</div>
            <table className="admin-table">
              <thead>
                <tr><th>Product</th><th>Variant</th><th className="num">Qty</th><th className="num">Price</th><th className="num">GST</th></tr>
              </thead>
              <tbody>
                {order.items.map(function (item: any, index: number) {
                  return (
                    <tr key={index}>
                      <td>{item.product_name}<div className="muted small-text">{item.sku}</div></td>
                      <td>{item.color} · {item.size}</td>
                      <td className="num">{item.quantity}</td>
                      <td className="num">{formatPrice(item.price)}</td>
                      <td className="num">
                        {Number(item.gst_rate) > 0 && (
                          <>
                            {Number(item.gst_rate)}%
                            <div className="muted small-text">{formatPrice(item.gst_amount)}</div>
                          </>
                        )}
                        {Number(item.gst_rate) === 0 && <span className="muted">—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="summary-row"><span>Subtotal</span><span>{formatPrice(order.subtotal)}</span></div>
            {Number(order.discount) > 0 && (
              <div className="summary-row discount"><span>Discount</span><span>−{formatPrice(order.discount)}</span></div>
            )}
            <div className="summary-row"><span>Shipping</span><span>{shippingText}</span></div>
            <div className="summary-row total"><span>Total</span><span>{formatPrice(order.total)}</span></div>

            {/* GST breakup (prices already include GST) */}
            {hasGst && (
              <div className="gst-box">
                <div className="panel-title">GST (included in price)</div>
                <div className="summary-row"><span>Taxable value</span><span>{formatPrice(order.tax.taxableTotal)}</span></div>
                {order.tax.type === "INTRA" && (
                  <>
                    <div className="summary-row"><span>CGST</span><span>{formatPrice(order.tax.cgst)}</span></div>
                    <div className="summary-row"><span>SGST</span><span>{formatPrice(order.tax.sgst)}</span></div>
                  </>
                )}
                {order.tax.type === "INTER" && (
                  <div className="summary-row"><span>IGST</span><span>{formatPrice(order.tax.igst)}</span></div>
                )}
                {Number(order.tax.shippingGst) > 0 && (
                  <div className="summary-row muted"><span>of which on shipping</span><span>{formatPrice(order.tax.shippingGst)}</span></div>
                )}
                <div className="summary-row total"><span>Total GST</span><span>{formatPrice(order.tax.totalTax)}</span></div>
                <div className="muted small-text">
                  {order.tax.type === "INTRA" && "Same state as warehouse → CGST + SGST"}
                  {order.tax.type === "INTER" && "Other state → IGST"}
                </div>
              </div>
            )}
            {hasGst === false && (
              <p className="muted small-text">GST not recorded (order placed before GST was added).</p>
            )}
          </div>

          <div className="panel">
            <div className="panel-title">Payments</div>
            {order.payments.length === 0 && <p className="muted">No payment yet.</p>}
            {order.payments.map(function (payment: any, index: number) {
              return (
                <div key={index} className="payment-row">
                  <div>
                    <strong>{formatPrice(payment.amount)}</strong> · {payment.status}
                    {payment.method !== null && " · " + payment.method}
                  </div>
                  <div className="muted small-text">Payment ID: {payment.razorpay_payment_id}</div>
                  {payment.razorpay_refund_id !== null && (
                    <div className="muted small-text">Refund ID: {payment.razorpay_refund_id}</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: customer, address, shipping, timeline */}
        <div className="admin-page">
          <div className="panel">
            <div className="panel-title">Customer</div>
            <p className="address-block">
              {order.customer.email}<br />
              {order.customer.phone}
            </p>
            {order.customer.isGuest && <span className="status-badge status-pending">Guest</span>}
            {order.customer.isGuest === false && <span className="status-badge status-paid">Registered</span>}
          </div>

          <div className="panel">
            <div className="panel-title">Ship to</div>
            <p className="address-block">
              <strong>{address.name}</strong><br />
              {addressLine}<br />
              {address.city}, {address.state} {address.pincode}<br />
              Phone: {address.phone}
            </p>
            {order.trackingNumber !== null && (
              <p className="small-text">🚚 {order.carrier} · <strong>{order.trackingNumber}</strong></p>
            )}
          </div>

          <div className="panel">
            <div className="panel-title">Timeline</div>
            <ul className="timeline">
              {order.history.map(function (row: any, index: number) {
                return (
                  <li key={index}>
                    <strong>{statusLabel(historyStatus(row))}</strong>
                    <span className="muted small-text">{formatDateTime(historyTime(row))}</span>
                    {row.note !== null && row.note !== undefined && <span className="small-text">“{row.note}”</span>}
                  </li>
                );
              })}
              <li>
                <strong>Order placed</strong>
                <span className="muted small-text">{formatDateTime(order.placedAt)}</span>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}