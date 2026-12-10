import { formatPrice } from "./format";

// Promo status in admin: Off / Scheduled / Expired / Used up / Active
export function promoStatus(promo: any) {
  const now = Date.now();
  if (promo.is_active === false) {
    return { label: "Off", className: "badge-hidden" };
  }
  if (promo.starts_at !== null && new Date(promo.starts_at).getTime() > now) {
    return { label: "Scheduled", className: "status-pending" };
  }
  if (promo.ends_at !== null && new Date(promo.ends_at).getTime() < now) {
    return { label: "Expired", className: "status-cancelled" };
  }
  if (promo.usage_limit !== null && promo.used_count >= promo.usage_limit) {
    return { label: "Used up", className: "status-cancelled" };
  }
  return { label: "Active", className: "badge-active" };
}

// "10% off (up to ₹200) · min ₹500"
export function describePromo(promo: any) {
  let text = "";
  if (promo.discount_type === "PERCENT") {
    text = Number(promo.discount_value) + "% off";
    if (promo.max_discount !== null) {
      text = text + " (up to " + formatPrice(promo.max_discount) + ")";
    }
  } else if (promo.discount_type === "FLAT") {
    text = formatPrice(promo.discount_value) + " off";
  } else if (promo.discount_type === "FREE_SHIPPING") {
    text = "Free shipping";
  } else if (promo.discount_type === "MULTI_BUY") {
    text = "Any " + promo.bundle_quantity + " for " + formatPrice(promo.bundle_price);
  }
  if (Number(promo.min_order_amount) > 0) {
    text = text + " · min " + formatPrice(promo.min_order_amount);
  }
  return text;
}

// ISO "2026-12-08T04:30:00Z" → "2026-12-08T10:00" (local time, for <input type="datetime-local">)
export function toLocalInput(iso: string | null) {
  if (iso === null || iso === undefined) {
    return "";
  }
  const date = new Date(iso);
  const pad = function (n: number) {
    return String(n).padStart(2, "0");
  };
  return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()) +
    "T" + pad(date.getHours()) + ":" + pad(date.getMinutes());
}

// "2026-12-08T10:00" (local) → ISO with Z (what the server's z.string().datetime() wants)
export function fromLocalInput(value: string) {
  if (value === "") {
    return null;
  }
  return new Date(value).toISOString();
}

// Banner status in admin: Off / Scheduled / Ended / Hidden (promo off) / Live
export function bannerStatus(banner: any) {
  const now = Date.now();
  if (banner.is_active === false) {
    return { label: "Off", className: "badge-hidden" };
  }
  if (banner.starts_at !== null && new Date(banner.starts_at).getTime() > now) {
    return { label: "Scheduled", className: "status-pending" };
  }
  if (banner.ends_at !== null && new Date(banner.ends_at).getTime() < now) {
    return { label: "Ended", className: "status-cancelled" };
  }
  if (banner.promo_live === false) {
    return { label: "Hidden · promo off", className: "status-cancelled" };
  }
  return { label: "Live", className: "badge-active" };
}