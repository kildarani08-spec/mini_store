import { formatPrice } from "../lib/format";

// Price breakdown box — used on the cart page and the checkout page
export default function OrderSummary(props: { prices: any; loading: boolean }) {
  const prices = props.prices;

  if (props.loading && prices === null) {
    return (
      <div className="panel">
        <h3 className="summary-title">Order summary</h3>
        <div className="skeleton skeleton-line" />
        <div className="skeleton skeleton-line short" />
        <div className="skeleton skeleton-line short" />
      </div>
    );
  }
  if (prices === null) {
    return null;
  }

  const shippingToPay = Number(prices.shippingFee) - Number(prices.shippingDiscount);
  let shippingText = formatPrice(shippingToPay);
  if (shippingToPay === 0) {
    shippingText = "Free";
  }

  return (
    <div className="panel">
      <h3 className="summary-title">Order summary</h3>

      <div className="summary-row">
        <span>Items subtotal</span>
        <span>{formatPrice(prices.itemsSubtotal)}</span>
      </div>

      {prices.appliedOffers.map(function (offer: any) {
        if (offer.type === "FREE_SHIPPING") {
          return null;                               // shown on the shipping line instead
        }
        let label = offer.name;
        if (offer.code !== null) {
          label = offer.name + " (" + offer.code + ")";
        }
        return (
          <div key={offer.name} className="summary-row discount">
            <span>{label}</span>
            <span>−{formatPrice(offer.amount)}</span>
          </div>
        );
      })}

      <div className="summary-row">
        <span>Shipping</span>
        <span className={shippingToPay === 0 ? "free" : ""}>{shippingText}</span>
      </div>
      <div className="summary-row muted small-text">
        <span>Tax</span>
        <span>Inclusive</span>
      </div>

      <div className="summary-row total">
        <span>Total</span>
        <span>{formatPrice(prices.total)}</span>
      </div>

      {Number(prices.itemDiscount) > 0 && (
        <div className="savings">You save {formatPrice(Number(prices.itemDiscount) + Number(prices.shippingDiscount))} on this order 🎉</div>
      )}
    </div>
  );
}