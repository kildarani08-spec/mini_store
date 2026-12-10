const IMAGE_BASE_URL = import.meta.env.VITE_IMAGE_BASE_URL;

// "1798.00" → "₹1,798"
export function formatPrice(value: string | number) {
  return "₹" + Number(value).toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

// "products/girls-floral-top.jpg" → full image URL
export function imageUrl(path: string | null) {
  if (path === null || path === "") {
    return "https://placehold.co/600x800?text=No+image";
  }
  if (path.startsWith("http")) {
    return path;
  }
  return IMAGE_BASE_URL + path;
}

const DATE_OPTIONS: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" };

// Today + N days → "Thu, 4 Dec"
function addDays(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toLocaleDateString("en-IN", DATE_OPTIONS);
}

// "Get it by Thu, 4 Dec" (product cards)
export function deliveryBy(days: number) {
  return "Get it by " + addDays(days);
}

// "Tue, 2 Dec – Thu, 4 Dec" (product page)
export function deliveryRange(fromDays: number, toDays: number) {
  return addDays(fromDays) + " – " + addDays(toDays);
}