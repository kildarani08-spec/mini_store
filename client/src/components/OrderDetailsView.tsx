import { formatPrice } from "../lib/format";

const STATUS_LABEL: Record<string, string> = {
    PENDING: "Payment pending",
    PAID: "Confirmed",
    SHIPPED: "Shipped",
    DELIVERED: "Delivered",
    CANCELLED: "Cancelled",
    REFUNDED: "Refunded"
};

// Tracker steps in order
const STEPS = ["PAID", "SHIPPED", "DELIVERED"];
const STEP_LABELS = ["Confirmed", "Shipped", "Delivered"];

export function statusLabel(status: string) {
    const label = STATUS_LABEL[status];
    if (label === undefined) {
        return status;
    }
    return label;
}

// "2026-12-04T13:54:06Z" → "4 Dec 2026"
export function formatDate(value: string) {
    const date = new Date(value);
    return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export default function OrderDetailsView(props: { order: any }) {
    const order = props.order;

    // Which tracker step are we on? (-1 = not on the tracker: pending/cancelled/refunded)
    let currentStep = -1;
    for (let i = 0; i < STEPS.length; i++) {
        if (STEPS[i] === order.status) {
            currentStep = i;
        }
    }

    const shippingToPay = Number(order.shippingFee) - Number(order.shippingDiscount);
    let shippingText = formatPrice(shippingToPay);
    if (shippingToPay === 0) {
        shippingText = "Free";
    }

    let paymentText = "";
    if (order.payment !== null && order.payment !== undefined) {
        paymentText = "Payment: " + order.payment.status;
        if (order.payment.method !== null) {
            paymentText = paymentText + " · " + order.payment.method;
        }
    }

    const address = order.shippingAddress;
    let addressLine = address.line1;
    if (address.line2 !== null && address.line2 !== "") {
        addressLine = addressLine + ", " + address.line2;
    }

    // Tracker steps
    const stepItems = [];
    for (let i = 0; i < STEPS.length; i++) {
        let className = "tracker-step";
        if (i < currentStep) {
            className = className + " done";
        } else if (i === currentStep) {
            className = className + " current";
        }
        stepItems.push(
            <div key={STEPS[i]} className={className}>
                <div className="tracker-dot" />
                <div className="tracker-label">{STEP_LABELS[i]}</div>
            </div>
        );
    }

    return (
        <div className="order-details">
            <div className="panel">
                <div className="order-head">
                    <div>
                        <div className="muted small-text">Order number</div>
                        <h2 className="order-title">{order.orderNumber}</h2>
                        <div className="muted small-text">Placed on {formatDate(order.placedAt)}</div>
                    </div>
                    <span className={"status-badge status-" + order.status.toLowerCase()}>{statusLabel(order.status)}</span>
                </div>

                {currentStep >= 0 && <div className="order-tracker">{stepItems}</div>}

                {order.status === "PENDING" && (
                    <p className="order-note">We're confirming your payment. This page updates automatically.</p>
                )}
                {order.status === "CANCELLED" && (
                    <p className="order-note warn">This order was cancelled. If money was deducted, it will be refunded within 5–7 working days.</p>
                )}
                {order.status === "REFUNDED" && (
                    <p className="order-note">Your refund has been started and will reach you in 5–7 working days.</p>
                )}
            </div>

            <div className="cart-layout">
                <div className="panel">
                    <div className="panel-title">Items</div>
                    {order.items.map(function (item: any, index: number) {
                        return (
                            <div key={index} className="order-item">
                                <div>
                                    <div className="order-item-name">{item.name}</div>
                                    <div className="muted small-text">{item.color} · {item.size} · Qty {item.quantity}</div>
                                </div>
                                <div>{formatPrice(item.lineTotal)}</div>
                            </div>
                        );
                    })}

                    <div className="panel-title" style={{ marginTop: 20 }}>Delivering to</div>
                    <p className="address-block">
                        <strong>{address.name}</strong><br />
                        {addressLine}<br />
                        {address.city}, {address.state} {address.pincode}<br />
                        Phone: {address.phone}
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
                        <div className="muted small-text">
                            Inclusive of all taxes
                            {Number(order.taxTotal) > 0 && " (GST " + formatPrice(order.taxTotal) + ")"}
                        </div>
                        {paymentText !== "" && <div className="muted small-text">{paymentText}</div>}
                    </div>
                </aside>
            </div>
        </div>
    );
}