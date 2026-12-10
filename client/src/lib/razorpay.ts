// Loads Razorpay's checkout script ONCE, only when the customer is about to pay
let loadingPromise: Promise<boolean> | null = null;

export function loadRazorpay() {
  if (loadingPromise !== null) {
    return loadingPromise;
  }
  loadingPromise = new Promise(function (resolve) {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = function () {
      resolve(true);
    };
    script.onerror = function () {
      loadingPromise = null;                // allow a retry later
      resolve(false);
    };
    document.body.appendChild(script);
  });
  return loadingPromise;
}