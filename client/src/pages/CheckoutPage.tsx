import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiRequest } from "../lib/api";
import { formatPrice } from "../lib/format";
import { loadRazorpay } from "../lib/razorpay";
import { useCart } from "../context/CartContext";
import OrderSummary from "../components/OrderSummary";
import { useAuth } from "../context/AuthContext";
import { isDefaultAddress } from "./AddressesPage";

// Staff roles can't place orders (the server blocks them too)
const STAFF_ROLES = ["super_admin"];

// The form fields, in screen order (also the order we jump to on errors)
const FIELDS = [
  { name: "email", label: "Email", placeholder: "you@example.com", section: "contact", full: true, digits: 0 },
  { name: "name", label: "Full name", placeholder: "Priya Sharma", section: "address", full: false, digits: 0 },
  { name: "phone", label: "Mobile number", placeholder: "10-digit mobile number", section: "address", full: false, digits: 10 },
  { name: "line1", label: "House no, street", placeholder: "12, MG Road", section: "address", full: true, digits: 0 },
  { name: "line2", label: "Area, landmark (optional)", placeholder: "Near Metro Station", section: "address", full: true, digits: 0 },
  { name: "pincode", label: "Pincode", placeholder: "560001", section: "address", full: false, digits: 6 },
  { name: "city", label: "City", placeholder: "Bengaluru", section: "address", full: false, digits: 0 },
  { name: "state", label: "State", placeholder: "Karnataka", section: "address", full: false, digits: 0 }
];
const EMPTY_FORM: Record<string, string> = {
  email: "", phone: "", name: "", line1: "", line2: "", city: "", state: "", pincode: ""
};

// One field → "" (OK) or the error message
function validateField(name: string, value: string, isLoggedIn: boolean, pincodeState: string | null) {
  const text = value.trim();
  if (name === "email") {
    if (isLoggedIn === true) {
      return "";
    }
    if (text === "") {
      return "Enter your email";
    }
    if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text) === false) {
      return "Enter a valid email, like name@example.com";
    }
    return "";
  }
  if (name === "phone") {
    if (text === "") {
      return "Enter your mobile number";
    }
    if (/^[6-9][0-9]{9}$/.test(text) === false) {
      return "Enter a valid 10-digit mobile number";
    }
    return "";
  }
  if (name === "pincode") {
    if (text === "") {
      return "Enter your pincode";
    }
    if (/^[1-9][0-9]{5}$/.test(text) === false) {
      return "Enter a valid 6-digit pincode";
    }
    return "";
  }
  if (name === "name") {
    if (text.length < 2) {
      return "Enter your full name";
    }
    return "";
  }
  if (name === "line1") {
    if (text.length < 3) {
      return "Enter your house number and street";
    }
    return "";
  }
  if (name === "city") {
    if (text === "") {
      return "Enter your city";
    }
    return "";
  }
  if (name === "state") {
    if (text === "") {
      return "Enter your state";
    }
    if (pincodeState !== null && text.toLowerCase() !== pincodeState.toLowerCase()) {
      return "Your pincode is in " + pincodeState;
    }
    return "";
  }
  return "";                                   // line2 is optional
}

function readSavedCode() {
  const saved = sessionStorage.getItem("promoCode");
  if (saved === null) {
    return "";
  }
  return saved;
}

export default function CheckoutPage() {
  const navigate = useNavigate();
  const cartInfo = useCart();
  const auth = useAuth();
  const isLoggedIn = auth.user !== null;
  const promoCode = readSavedCode();

  const [form, setForm] = useState<Record<string, string>>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [prices, setPrices] = useState<any>(null);
  const [priceLoading, setPriceLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const [problems, setProblems] = useState<string[]>([]);
  const [pincodeState, setPincodeState] = useState<string | null>(null);
  const [pincodeHint, setPincodeHint] = useState("");
  const [pincodeCity, setPincodeCity] = useState<string | null>(null);

  // Saved addresses (logged-in users)
  const [savedAddresses, setSavedAddresses] = useState<any[]>([]);
  const [addressesLoading, setAddressesLoading] = useState(false);
  const [selectedAddressId, setSelectedAddressId] = useState<number | null>(null); // null = new address
  const [saveNewAddress, setSaveNewAddress] = useState(true);
  const addressSavedOnce = useRef(false);

  // Created ONCE per checkout → retries return the same order (no duplicates)
  const idempotencyKey = useRef(crypto.randomUUID());
  // Input elements, so we can jump to the first wrong field
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(function () {
    const body: Record<string, string> = {};
    if (promoCode !== "") {
      body.code = promoCode;
    }
    apiRequest("/promos/preview", { method: "POST", body: body })
      .then(function (data) {
        setPrices(data.prices);
      })
      .catch(function () {
        setPrices(null);
      })
      .finally(function () {
        setPriceLoading(false);
      });
  }, []);

  // Logged in → load saved addresses, preselect the default
  useEffect(function () {
    if (isLoggedIn === false) {
      setSavedAddresses([]);
      setSelectedAddressId(null);
      return;
    }
    setAddressesLoading(true);
    apiRequest("/addresses")
      .then(function (data) {
        const sorted = [];
        for (let i = 0; i < data.addresses.length; i++) {
          if (isDefaultAddress(data.addresses[i])) {
            sorted.push(data.addresses[i]);
          }
        }
        for (let i = 0; i < data.addresses.length; i++) {
          if (isDefaultAddress(data.addresses[i]) === false) {
            sorted.push(data.addresses[i]);
          }
        }
        setSavedAddresses(sorted);
        if (sorted.length > 0) {
          setSelectedAddressId(sorted[0].id);   // default (or first) is preselected
        } else {
          setSelectedAddressId(null);           // none saved → show the form
        }
      })
      .catch(function () {
        setSavedAddresses([]);                  // can't load → just use the form
        setSelectedAddressId(null);
      })
      .finally(function () {
        setAddressesLoading(false);
      });
  }, [isLoggedIn]);

  // Using a saved address? (then the form is hidden and not validated)
  let useSaved = false;
  if (isLoggedIn && selectedAddressId !== null) {
    useSaved = true;
  }

  function setFieldError(name: string, value: string, knownPincodeState: string | null) {
    setErrors(function (old) {
      const next = Object.assign({}, old);
      next[name] = validateField(name, value, isLoggedIn, knownPincodeState);
      return next;
    });
  }

  // Typing: phone/pincode accept digits only; a shown error updates live
  function handleChange(name: string, rawValue: string, digits: number) {
    setMessage("");
    let value = rawValue;
    if (digits > 0) {
      value = rawValue.replace(/[^0-9]/g, "").substring(0, digits);
    }
    setForm(function (old) {
      const next = Object.assign({}, old);
      next[name] = value;
      return next;
    });
    if (name === "pincode") {
      setPincodeState(null);                 // a new pincode must be looked up again
      setPincodeHint("");
      setPincodeCity(null);
    }
    if (touched[name] === true) {
      let knownState = pincodeState;
      if (name === "pincode") {
        knownState = null;
      }
      setFieldError(name, value, knownState);
    }
  }

  // Look up the pincode → fill and lock city + state, show the delivery time
  async function lookupPincode(pincode: string) {
    try {
      const data = await apiRequest("/delivery/estimate?pincode=" + pincode);
      setPincodeCity(data.city);
      if (data.city !== null) {
        setForm(function (old) {
          const next = Object.assign({}, old);
          next.city = data.city;               // the pincode decides the city
          return next;
        });
        setFieldError("city", data.city, data.state);
      }
      setPincodeState(data.state);
      setPincodeHint("Delivers in " + data.minDays + "–" + data.maxDays + " days · " + data.zone);
      if (data.state !== null) {
        setForm(function (old) {
          const next = Object.assign({}, old);
          next.state = data.state;              // the pincode decides the state
          return next;
        });
        setFieldError("state", data.state, data.state);
        setTouched(function (old) {
          const next = Object.assign({}, old);
          next.state = true;
          return next;
        });
      }
    } catch (error) {
      setPincodeState(null);                   // lookup failed → don't block; the server checks again
    }
  }

  // Leaving a field: mark it touched and check it
  function handleBlur(name: string) {
    setTouched(function (old) {
      const next = Object.assign({}, old);
      next[name] = true;
      return next;
    });
    setFieldError(name, form[name], pincodeState);
    if (name === "pincode" && validateField("pincode", form.pincode, isLoggedIn, null) === "") {
      lookupPincode(form.pincode);
    }
  }

  // Before paying: check every field; show all errors; focus the first wrong one
  function validateAll() {
    const allErrors: Record<string, string> = {};
    const allTouched: Record<string, boolean> = {};
    let firstBad = "";
    for (let i = 0; i < FIELDS.length; i++) {
      const name = FIELDS[i].name;
      const error = validateField(name, form[name], isLoggedIn, pincodeState);
      allErrors[name] = error;
      allTouched[name] = true;
      if (error !== "" && firstBad === "") {
        firstBad = name;
      }
    }
    setErrors(allErrors);
    setTouched(allTouched);
    if (firstBad !== "") {
      const element = inputRefs.current[firstBad];
      if (element !== null && element !== undefined) {
        element.focus();
        element.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return false;
    }
    return true;
  }

  async function placeOrderAndPay() {
    setMessage("");
    setProblems([]);

    // Saved address → nothing to type, nothing to validate
    if (useSaved === false) {
      if (validateAll() === false) {
        return;
      }
    }
    setWorking(true);

    const email = form.email.trim().toLowerCase();

    try {
      // 1. Build the order body
      const orderBody: Record<string, any> = {};

      if (useSaved) {
        orderBody.addressId = selectedAddressId;
      } else {
        const address: Record<string, string> = {
          name: form.name.trim(), phone: form.phone, line1: form.line1.trim(),
          city: form.city.trim(), state: form.state.trim(), pincode: form.pincode
        };
        if (form.line2.trim() !== "") {
          address.line2 = form.line2.trim();
        }
        orderBody.shippingAddress = address;

        // Logged in + "Save this address" ticked → save it once (failure doesn't block the order)
        if (isLoggedIn && saveNewAddress && addressSavedOnce.current === false) {
          addressSavedOnce.current = true;
          try {
            const saveBody: Record<string, any> = Object.assign({}, address);
            saveBody.isDefault = savedAddresses.length === 0;   // first address becomes default
            await apiRequest("/addresses", { method: "POST", body: saveBody });
          } catch (saveErr) {
            // not important for paying; the order still uses this address
          }
        }
      }

      if (isLoggedIn === false) {
        orderBody.guestEmail = email;
        orderBody.guestPhone = form.phone;
      }
      if (promoCode !== "") {
        orderBody.promoCode = promoCode;
      }

      // 2. Create (or replay) the order
      const orderData = await apiRequest("/orders", {
        method: "POST",
        body: orderBody,
        headers: { "Idempotency-Key": idempotencyKey.current }
      });
      const orderNumber = orderData.order.orderNumber;
      if (isLoggedIn === false) {
        sessionStorage.setItem("lastOrderEmail", email);
      }

      // 3. Load Razorpay's script
      const loaded = await loadRazorpay();
      if (loaded === false) {
        setMessage("Couldn't load the payment window. Check your connection and try again.");
        setWorking(false);
        return;
      }

      // 4. Create the Razorpay order
      const payBody: Record<string, string> = { orderNumber: orderNumber };
      if (isLoggedIn === false) {
        payBody.email = email;
      }
      let payData = null;
      try {
        payData = await apiRequest("/payments/create", { method: "POST", body: payBody });
      } catch (payErr: any) {
        if (payErr.status === 409) {
          idempotencyKey.current = crypto.randomUUID();   // old order expired → next try makes a new one
        }
        throw payErr;
      }

      // 5. Open the Razorpay popup
      const RazorpayCheckout = (window as any).Razorpay;
      const checkout = new RazorpayCheckout({
        key: payData.keyId,
        amount: payData.amount,
        currency: payData.currency,
        order_id: payData.razorpayOrderId,
        name: "Mini Store",
        description: "Order " + orderNumber,
        prefill: payData.prefill,
        theme: { color: "#b4441b" },
        handler: async function (response: any) {
          try {
            await apiRequest("/payments/verify", { method: "POST", body: response });
          } catch (verifyErr) {
            // Not a problem: the webhook / reconciliation still confirms the payment
          }
          sessionStorage.removeItem("promoCode");
          navigate("/order-success/" + orderNumber);
        },
        modal: {
          ondismiss: function () {
            setWorking(false);
            setMessage("Payment not completed. Your items are reserved for 15 minutes, so you can try again.");
          }
        }
      });
      checkout.on("payment.failed", function (response: any) {
        setMessage("Payment failed: " + response.error.description + ". You can try again.");
      });
      checkout.open();
    } catch (err: any) {
      if (err.data !== null && err.data !== undefined && Array.isArray(err.data.problems)) {
        setProblems(err.data.problems);
      }
      const isPincodeError = err.status === 400 && String(err.message).startsWith("Pincode");
      if (isPincodeError && useSaved) {
        // Saved address has a pincode we can't deliver to → message near the Pay button
        setMessage(err.message + " Please choose another address or edit this one.");
      } else if (isPincodeError) {
        // Show it under the pincode field, where the customer can fix it
        setErrors(function (old) {
          const next = Object.assign({}, old);
          next.pincode = err.message;
          return next;
        });
        setTouched(function (old) {
          const next = Object.assign({}, old);
          next.pincode = true;
          return next;
        });
        const element = inputRefs.current["pincode"];
        if (element !== null && element !== undefined) {
          element.focus();
        }
      } else if (err.status >= 500) {
        setMessage("We couldn't place your order right now. Please try again in a moment.");
      } else {
        setMessage(err.message);
      }
      setWorking(false);
    }
  }

  // One labelled input with its own error message
  function renderField(field: any) {
    let error = "";
    if (touched[field.name] === true && errors[field.name] !== undefined) {
      error = errors[field.name];
    }
    let wrapperClass = "field";
    if (field.full === true) {
      wrapperClass = "field full";
    }
    let inputClass = "input";
    if (error !== "") {
      inputClass = "input invalid";
    }
    let inputMode: "numeric" | "email" | "text" = "text";
    if (field.digits > 0) {
      inputMode = "numeric";
    } else if (field.name === "email") {
      inputMode = "email";
    }
    let maxLength = 200;
    if (field.digits > 0) {
      maxLength = field.digits;
    }
    let locked = false;
    if (field.name === "state" && pincodeState !== null) {
      locked = true;
    }
    if (field.name === "city" && pincodeCity !== null) {
      locked = true;
    }

    return (
      <label key={field.name} className={wrapperClass}>
        <span className="field-label">{field.label}</span>
        <input
          ref={function (element) { inputRefs.current[field.name] = element; }}
          className={inputClass}
          placeholder={field.placeholder}
          value={form[field.name]}
          inputMode={inputMode}
          maxLength={maxLength}
          readOnly={locked}
          aria-invalid={error !== ""}
          onChange={function (e) { handleChange(field.name, e.target.value, field.digits); }}
          onBlur={function () { handleBlur(field.name); }}
        />
        {error !== "" && <span className="field-error">{error}</span>}
        {field.name === "city" && pincodeCity !== null && <span className="field-hint">Filled from your pincode</span>}
        {field.name === "pincode" && pincodeHint !== "" && error === "" && <span className="field-hint">{pincodeHint}</span>}
      </label>
    );
  }

  // One saved address as a radio card
  function renderSavedAddress(address: any) {
    let optionClass = "address-option";
    if (selectedAddressId === address.id) {
      optionClass = optionClass + " selected";
    }
    let line = address.line1;
    if (address.line2 !== null && address.line2 !== undefined && address.line2 !== "") {
      line = line + ", " + address.line2;
    }
    return (
      <label key={address.id} className={optionClass}>
        <input
          type="radio"
          name="deliveryAddress"
          checked={selectedAddressId === address.id}
          onChange={function () { setSelectedAddressId(address.id); setMessage(""); }}
        />
        <div>
          <div className="address-option-name">
            {address.name}
            {isDefaultAddress(address) && <span className="default-badge">Default</span>}
          </div>
          <div className="muted small-text">{line}</div>
          <div className="muted small-text">{address.city}, {address.state} {address.pincode} · {address.phone}</div>
        </div>
      </label>
    );
  }

  // ⭐ Admin/staff accounts can't buy (all hooks are above, so this early return is safe)
  if (auth.user !== null && STAFF_ROLES.indexOf(auth.user.role) !== -1) {
    return (
      <div className="empty-state">
        <div className="empty-icon">🔒</div>
        <h3>Admin accounts can't place orders</h3>
        <p className="muted">Log out and use a customer account to test checkout.</p>
        <Link to="/admin" className="button primary">Go to admin</Link>
      </div>
    );
  }

  if (cartInfo.itemCount === 0 && working === false) {
    return (
      <div className="empty-state">
        <div className="empty-icon">🛍️</div>
        <h3>Your cart is empty</h3>
        <Link to="/shop" className="button primary">Start shopping</Link>
      </div>
    );
  }

  const contactFields = [];
  const addressFields = [];
  for (let i = 0; i < FIELDS.length; i++) {
    if (FIELDS[i].section === "contact") {
      contactFields.push(FIELDS[i]);
    } else {
      addressFields.push(FIELDS[i]);
    }
  }

  let payLabel = "Pay securely";
  if (prices !== null) {
    payLabel = "Pay " + formatPrice(prices.total);
  }
  if (working) {
    payLabel = "Please wait…";
  }

  let newOptionClass = "address-option";
  if (selectedAddressId === null) {
    newOptionClass = newOptionClass + " selected";
  }

  return (
    <div>
      <div className="breadcrumb"><Link to="/">Home</Link> / <Link to="/cart">Cart</Link> / Checkout</div>
      <h1 className="page-title" style={{ marginBottom: 20 }}>Checkout</h1>

      <div className="cart-layout">
        <div className="checkout-forms">
          {isLoggedIn === false && (
            <div className="panel">
              <div className="panel-title">Contact</div>
              <p className="muted small-text">Checking out as a guest. We'll email your order confirmation.</p>
              <div className="form-grid">
                {contactFields.map(function (field) {
                  return renderField(field);
                })}
              </div>
            </div>
          )}

          <div className="panel">
            <div className="panel-head">
              <div className="panel-title">Delivery address</div>
              {isLoggedIn && <Link to="/account/addresses" className="small-text">Manage addresses</Link>}
            </div>

            {addressesLoading && (
              <div><div className="skeleton skeleton-line" /><div className="skeleton skeleton-line short" /></div>
            )}

            {addressesLoading === false && savedAddresses.length > 0 && (
              <div className="address-options">
                {savedAddresses.map(function (address) {
                  return renderSavedAddress(address);
                })}
                <label className={newOptionClass}>
                  <input
                    type="radio"
                    name="deliveryAddress"
                    checked={selectedAddressId === null}
                    onChange={function () { setSelectedAddressId(null); setMessage(""); }}
                  />
                  <div className="address-option-name">+ Deliver to a new address</div>
                </label>
              </div>
            )}

            {addressesLoading === false && useSaved === false && (
              <div>
                <div className="form-grid">
                  {addressFields.map(function (field) {
                    return renderField(field);
                  })}
                </div>
                {isLoggedIn && (
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={saveNewAddress}
                      onChange={function (e) { setSaveNewAddress(e.target.checked); }}
                    />
                    Save this address for next time
                  </label>
                )}
              </div>
            )}
          </div>
        </div>

        <aside className="cart-side">
          <OrderSummary prices={prices} loading={priceLoading} />

          {message !== "" && <p className="error">{message}</p>}
          {problems.length > 0 && (
            <ul className="error small-text">
              {problems.map(function (problem, index) {
                return <li key={index}>{problem}</li>;
              })}
            </ul>
          )}

          <button className="button primary wide" disabled={working || addressesLoading} onClick={placeOrderAndPay}>
            {payLabel}
          </button>
          <div className="trust-row">
            <span>🔒 Payments secured by Razorpay</span>
            <span>Reserved for 15 min after you click Pay</span>
          </div>
        </aside>
      </div>
    </div>
  );
}