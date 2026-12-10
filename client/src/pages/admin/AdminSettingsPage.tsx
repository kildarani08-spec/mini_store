import { useEffect, useState } from "react";
import { apiRequest } from "../../lib/api";

export default function AdminSettingsPage() {
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [warehouseState, setWarehouseState] = useState("");

  const [shippingFee, setShippingFee] = useState("");
  const [minDays, setMinDays] = useState("");
  const [maxDays, setMaxDays] = useState("");
  const [promosEnabled, setPromosEnabled] = useState(true);
  const [maxQty, setMaxQty] = useState("");
  const [pageSize, setPageSize] = useState("");

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [changed, setChanged] = useState(false);
  const [cacheMessage, setCacheMessage] = useState("");

  function fill(data: any) {
    setShippingFee(String(data.shippingFee));
    let parts = ["5", "7"];
    if (typeof data.defaultDeliveryDays === "string" && data.defaultDeliveryDays.indexOf("-") > 0) {
      parts = data.defaultDeliveryDays.split("-");
    }
    setMinDays(parts[0]);
    setMaxDays(parts[1]);
    setPromosEnabled(data.promosEnabled);
    setMaxQty(String(data.cartMaxQtyPerItem));
    setPageSize(String(data.productPageSize));
    setWarehouseState(data.warehouseState);
    setChanged(false);
  }

  useEffect(function () {
    apiRequest("/admin/settings")
      .then(function (data) { fill(data); setLoaded(true); })
      .catch(function (err) { setLoadError(err.message); });
  }, []);

  // Every input change: update value + show "Unsaved changes"
  function edit(setter: (value: any) => void, value: any) {
    setter(value);
    setChanged(true);
    setMessage("");
  }

  function digits(text: string) {
    return text.replace(/[^0-9]/g, "");
  }

  function checkRange(next: Record<string, string>, name: string, text: string, min: number, max: number) {
    const number = Number(text);
    if (text === "" || number < min || number > max) {
      next[name] = min + " to " + max;
    }
  }

  function validate() {
    const next: Record<string, string> = {};
    checkRange(next, "shippingFee", shippingFee, 0, 1000);
    checkRange(next, "minDays", minDays, 1, 60);
    checkRange(next, "maxDays", maxDays, 1, 60);
    if (next.minDays === undefined && next.maxDays === undefined && Number(minDays) > Number(maxDays)) {
      next.maxDays = "Must be ≥ min days";
    }
    checkRange(next, "maxQty", maxQty, 1, 50);
    checkRange(next, "pageSize", pageSize, 1, 48);
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setFormError("");
    setMessage("");
    if (validate() === false) {
      return;
    }
    setSaving(true);
    try {
      const data = await apiRequest("/admin/settings", {
        method: "PATCH",
        body: {
          shippingFee: Number(shippingFee),
          defaultDeliveryDays: Number(minDays) + "-" + Number(maxDays),
          promosEnabled: promosEnabled,
          cartMaxQtyPerItem: Number(maxQty),
          productPageSize: Number(pageSize)
        }
      });
      fill(data);
      setMessage("Settings saved. The shop uses them now.");
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function clearCache() {
    setCacheMessage("");
    try {
      await apiRequest("/admin/cache/clear", { method: "POST" });
      setCacheMessage("Shop cache refreshed");
    } catch (err: any) {
      setCacheMessage(err.message);
    }
  }

  function inputClass(name: string) {
    if (errors[name] !== undefined) {
      return "invalid";
    }
    return "";
  }

  function fieldError(name: string) {
    if (errors[name] === undefined) {
      return null;
    }
    return <div className="field-error">{errors[name]}</div>;
  }

  if (loadError !== "") {
    return <div className="admin-page"><div className="form-error">{loadError}</div></div>;
  }
  if (loaded === false) {
    return <div className="panel"><div className="skeleton skeleton-line" /></div>;
  }

  return (
    <div className="admin-page">
      <div className="page-head">
        <h1>Settings</h1>
        {changed && <span className="unsaved-tag">Unsaved changes</span>}
      </div>

      <form onSubmit={handleSave} noValidate className="settings-form">
        {/* Shipping & delivery */}
        <div className="panel admin-form">
          <div className="panel-title">Shipping & delivery</div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="s-fee">Shipping fee (₹)</label>
              <input id="s-fee" className={inputClass("shippingFee")} inputMode="numeric" value={shippingFee}
                onChange={function (e) { edit(setShippingFee, digits(e.target.value)); }} />
              <div className="field-hint">Added to every order. 0 = free shipping.</div>
              {fieldError("shippingFee")}
            </div>
            <div className="field">
              <label>Delivery time (days)</label>
              <div className="inline-inputs">
                <input aria-label="Min days" className={inputClass("minDays")} inputMode="numeric" value={minDays}
                  onChange={function (e) { edit(setMinDays, digits(e.target.value)); }} />
                <span>to</span>
                <input aria-label="Max days" className={inputClass("maxDays")} inputMode="numeric" value={maxDays}
                  onChange={function (e) { edit(setMaxDays, digits(e.target.value)); }} />
              </div>
              <div className="field-hint">Shown as "Get it by …" when the pincode has no exact estimate.</div>
              {fieldError("minDays")}
              {fieldError("maxDays")}
            </div>
          </div>
        </div>

        {/* Discounts */}
        <div className="panel admin-form">
          <div className="panel-title">Discounts</div>
          <label className="checkbox-row">
            <input type="checkbox" checked={promosEnabled} onChange={function (e) { edit(setPromosEnabled, e.target.checked); }} />
            Discount codes are on
          </label>
          <div className="field-hint">
            Master switch. Off = no code works at checkout and promo banners hide, even if a code is Active.
          </div>
        </div>

        {/* Cart & shop */}
        <div className="panel admin-form">
          <div className="panel-title">Cart & shop</div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="s-qty">Max quantity per item in cart</label>
              <input id="s-qty" className={inputClass("maxQty")} inputMode="numeric" value={maxQty}
                onChange={function (e) { edit(setMaxQty, digits(e.target.value)); }} />
              {fieldError("maxQty")}
            </div>
            <div className="field">
              <label htmlFor="s-page">Products per page</label>
              <input id="s-page" className={inputClass("pageSize")} inputMode="numeric" value={pageSize}
                onChange={function (e) { edit(setPageSize, digits(e.target.value)); }} />
              {fieldError("pageSize")}
            </div>
          </div>
        </div>

        {/* Tax (read-only) */}
        <div className="panel admin-form">
          <div className="panel-title">Tax (GST)</div>
          <p className="small-text">
            Store state: <strong>{warehouseState}</strong>. Orders to {warehouseState} get CGST + SGST, other states get IGST.
          </p>
          <div className="field-hint">Prices include GST: 5% up to ₹2,500 per piece, 18% above. Set the state in the server .env (WAREHOUSE_STATE).</div>
        </div>

        {formError !== "" && <div className="form-error">{formError}</div>}
        {message !== "" && <div className="form-success">{message}</div>}

        <div className="form-actions">
          <button type="submit" className="button primary" disabled={saving || changed === false}>
            {saving && "Saving…"}
            {saving === false && "Save settings"}
          </button>
        </div>
      </form>

      {/* Advanced */}
      <div className="panel">
        <div className="panel-title">Advanced</div>
        <p className="small-text muted">Saving settings already refreshes the shop. Use this only if the shop looks out of date.</p>
        <button type="button" className="button small" onClick={clearCache}>Refresh shop cache</button>
        {cacheMessage !== "" && <span className="small-text"> {cacheMessage}</span>}
      </div>
    </div>
  );
}