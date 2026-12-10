import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { apiRequest } from "../../lib/api";
import { formatPrice } from "../../lib/format";
import { describePromo, promoStatus, toLocalInput, fromLocalInput } from "../../lib/promoDisplay";
import { formatDate } from "../../components/OrderDetailsView";

const CODE_PATTERN = /^[A-Z0-9]{3,30}$/;

// "" → null, "12.5" → 12.5, "abc" → NaN
function parseNum(text: string) {
  if (text.trim() === "") {
    return null;
  }
  return Number(text);
}

function numText(value: any) {
  if (value === null || value === undefined) {
    return "";
  }
  return String(Number(value));
}

// Redemption rows may name fields differently → read safely
function pick(row: any, names: string[]) {
  for (let i = 0; i < names.length; i++) {
    if (row[names[i]] !== undefined && row[names[i]] !== null) {
      return row[names[i]];
    }
  }
  return null;
}

export default function AdminDiscountEditPage() {
  const params = useParams();
  const navigate = useNavigate();
  const isNew = params.id === "new";

  const [promo, setPromo] = useState<any>(null);
  const [categories, setCategories] = useState<any[]>([]);
  const [redemptions, setRedemptions] = useState<any[]>([]);
  const [loadError, setLoadError] = useState("");

  // Form
  const [text, setText] = useState<Record<string, string>>({
    name: "", code: "", discountValue: "", maxDiscount: "", bundleQuantity: "2", bundlePrice: "",
    minOrderAmount: "0", priority: "100", startsAt: "", endsAt: "", usageLimit: "", perCustomerLimit: ""
  });
  const [triggerType, setTriggerType] = useState("CODE");
  const [discountType, setDiscountType] = useState("PERCENT");
  const [flags, setFlags] = useState<Record<string, boolean>>({
    combinable: false, firstOrderOnly: false, loggedInOnly: false, isActive: true
  });
  const [includeIds, setIncludeIds] = useState<number[]>([]);
  const [excludeIds, setExcludeIds] = useState<number[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  // Load categories + (edit) the promo and its uses
  useEffect(function () {
    apiRequest("/admin/categories")
      .then(function (data) { setCategories(data.categories); })
      .catch(function () { setCategories([]); });

    if (isNew) {
      return;
    }

    apiRequest("/admin/promos")
      .then(function (data) {
        let found = null;
        for (let i = 0; i < data.promos.length; i++) {
          if (String(data.promos[i].id) === params.id) {
            found = data.promos[i];
          }
        }
        if (found === null) {
          setLoadError("Discount not found");
          return;
        }
        setPromo(found);
        fillForm(found);
      })
      .catch(function (err) { setLoadError(err.message); });

    apiRequest("/admin/promos/" + params.id + "/redemptions")
      .then(function (data) {
        if (Array.isArray(data)) {
          setRedemptions(data);
        } else if (data !== null && Array.isArray(data.redemptions)) {
          setRedemptions(data.redemptions);
        }
      })
      .catch(function () { setRedemptions([]); });
  }, [params.id]);

  // DB row (snake_case) → form fields
  function fillForm(row: any) {
    setText({
      name: row.name,
      code: row.code === null ? "" : row.code,
      discountValue: numText(row.discount_value),
      maxDiscount: numText(row.max_discount),
      bundleQuantity: numText(row.bundle_quantity),
      bundlePrice: numText(row.bundle_price),
      minOrderAmount: numText(row.min_order_amount),
      priority: String(row.priority),
      startsAt: toLocalInput(row.starts_at),
      endsAt: toLocalInput(row.ends_at),
      usageLimit: numText(row.usage_limit),
      perCustomerLimit: numText(row.per_customer_limit)
    });
    setTriggerType(row.trigger_type);
    setDiscountType(row.discount_type);
    setFlags({
      combinable: row.combinable,
      firstOrderOnly: row.first_order_only,
      loggedInOnly: row.logged_in_only,
      isActive: row.is_active
    });
    const include: number[] = [];
    const exclude: number[] = [];
    for (let i = 0; i < row.categories.length; i++) {
      if (row.categories[i].rule === "INCLUDE") {
        include.push(row.categories[i].categoryId);
      } else {
        exclude.push(row.categories[i].categoryId);
      }
    }
    setIncludeIds(include);
    setExcludeIds(exclude);
  }

  function setField(name: string, value: string) {
    setText(function (old) {
      const next = Object.assign({}, old);
      next[name] = value;
      return next;
    });
  }

  function setFlag(name: string, value: boolean) {
    setFlags(function (old) {
      const next = Object.assign({}, old);
      next[name] = value;
      return next;
    });
  }

  function toggleId(list: number[], id: number) {
    const next: number[] = [];
    let found = false;
    for (let i = 0; i < list.length; i++) {
      if (list[i] === id) {
        found = true;
      } else {
        next.push(list[i]);
      }
    }
    if (found === false) {
      next.push(id);
    }
    return next;
  }

  // Same rules as the server (promoSchemas.ts), so errors show before saving
  function validate() {
    const next: Record<string, string> = {};
    if (text.name.trim() === "") {
      next.name = "Enter a name";
    }

    if (isNew) {
      if (triggerType === "CODE" && CODE_PATTERN.test(text.code) === false) {
        next.code = "3–30 capital letters or numbers, e.g. WELCOME10";
      }
      const value = parseNum(text.discountValue);
      if (discountType === "PERCENT" && (value === null || Number.isNaN(value) || value < 1 || value > 100)) {
        next.discountValue = "Enter a percent from 1 to 100";
      }
      if (discountType === "FLAT" && (value === null || Number.isNaN(value) || value <= 0)) {
        next.discountValue = "Enter an amount greater than 0";
      }
      if (discountType === "MULTI_BUY") {
        const quantity = parseNum(text.bundleQuantity);
        const bundlePrice = parseNum(text.bundlePrice);
        if (quantity === null || Number.isInteger(quantity) === false || quantity < 2) {
          next.bundleQuantity = "2 or more";
        }
        if (bundlePrice === null || Number.isNaN(bundlePrice) || bundlePrice <= 0) {
          next.bundlePrice = "Enter the bundle price";
        }
      }
    }

    const maxDiscount = parseNum(text.maxDiscount);
    if (maxDiscount !== null && (Number.isNaN(maxDiscount) || maxDiscount <= 0)) {
      next.maxDiscount = "Must be greater than 0";
    }
    const minOrder = parseNum(text.minOrderAmount);
    if (minOrder !== null && (Number.isNaN(minOrder) || minOrder < 0)) {
      next.minOrderAmount = "0 or more";
    }
    const priority = parseNum(text.priority);
    if (priority === null || Number.isInteger(priority) === false || priority < 0 || priority > 1000) {
      next.priority = "Whole number from 0 to 1000";
    }
    const usageLimit = parseNum(text.usageLimit);
    if (usageLimit !== null && (Number.isInteger(usageLimit) === false || usageLimit <= 0)) {
      next.usageLimit = "Whole number above 0, or leave empty";
    }
    const perCustomer = parseNum(text.perCustomerLimit);
    if (perCustomer !== null && (Number.isInteger(perCustomer) === false || perCustomer <= 0)) {
      next.perCustomerLimit = "Whole number above 0, or leave empty";
    }
    if (text.startsAt !== "" && text.endsAt !== "" && new Date(text.endsAt) <= new Date(text.startsAt)) {
      next.endsAt = "End must be after start";
    }
    for (let i = 0; i < includeIds.length; i++) {
      if (excludeIds.includes(includeIds[i])) {
        next.categories = "A category can't be both included and excluded";
      }
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  }

  // Form → body (camelCase; empty optional fields are not sent)
  function buildBody() {
    const body: Record<string, any> = {
      name: text.name.trim(),
      combinable: flags.combinable,
      priority: Number(text.priority),
      firstOrderOnly: flags.firstOrderOnly,
      loggedInOnly: flags.loggedInOnly,
      includeCategoryIds: includeIds,
      excludeCategoryIds: excludeIds
    };

    const minOrder = parseNum(text.minOrderAmount);
    if (minOrder !== null) {
      body.minOrderAmount = minOrder;
    }
    if (discountType === "PERCENT" && parseNum(text.maxDiscount) !== null) {
      body.maxDiscount = parseNum(text.maxDiscount);
    }
    if (text.endsAt !== "") {
      body.endsAt = fromLocalInput(text.endsAt);
    }
    if (parseNum(text.usageLimit) !== null) {
      body.usageLimit = parseNum(text.usageLimit);
    }
    if (parseNum(text.perCustomerLimit) !== null) {
      body.perCustomerLimit = parseNum(text.perCustomerLimit);
    }

    if (isNew) {
      body.triggerType = triggerType;
      body.discountType = discountType;
      if (triggerType === "CODE") {
        body.code = text.code;
      }
      if (discountType === "PERCENT" || discountType === "FLAT") {
        body.discountValue = parseNum(text.discountValue);
      }
      if (discountType === "MULTI_BUY") {
        body.bundleQuantity = parseNum(text.bundleQuantity);
        body.bundlePrice = parseNum(text.bundlePrice);
      }
      if (text.startsAt !== "") {
        body.startsAt = fromLocalInput(text.startsAt);
      }
    } else {
      body.isActive = flags.isActive;
    }
    return body;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setFormError("");
    setMessage("");
    if (validate() === false) {
      return;
    }
    setSaving(true);
    try {
      if (isNew) {
        await apiRequest("/admin/promos", { method: "POST", body: buildBody() });
        navigate("/admin/discounts");
      } else {
        await apiRequest("/admin/promos/" + params.id, { method: "PATCH", body: buildBody() });
        setMessage("Saved");
      }
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function inputClass(field: string) {
    if (errors[field] !== undefined) {
      return "invalid";
    }
    return "";
  }

  function fieldError(field: string) {
    if (errors[field] === undefined) {
      return null;
    }
    return <div className="field-error">{errors[field]}</div>;
  }

  function textInput(field: string, label: string, placeholder: string, hint: string) {
    return (
      <div className="field">
        <label htmlFor={"d-" + field}>{label}</label>
        <input id={"d-" + field} className={inputClass(field)} value={text[field]} placeholder={placeholder}
          onChange={function (e) { setField(field, e.target.value); }} />
        {hint !== "" && <div className="field-hint">{hint}</div>}
        {fieldError(field)}
      </div>
    );
  }

  function checkbox(field: string, label: string) {
    return (
      <label className="checkbox-row">
        <input type="checkbox" checked={flags[field]} onChange={function (e) { setFlag(field, e.target.checked); }} />
        {label}
      </label>
    );
  }

  if (loadError !== "") {
    return (
      <div className="admin-page">
        <Link to="/admin/discounts" className="back-link">← Discounts</Link>
        <div className="form-error">{loadError}</div>
      </div>
    );
  }
  if (isNew === false && promo === null) {
    return <div className="panel"><div className="skeleton skeleton-line" /><div className="skeleton skeleton-line short" /></div>;
  }

  let title = "Create discount";
  if (isNew === false) {
    title = promo.name;
  }

  return (
    <div className="admin-page">
      <Link to="/admin/discounts" className="back-link">← Discounts</Link>
      <div className="page-head">
        <h1>{title}</h1>
        {promo !== null && (
          <span className={"status-badge " + promoStatus(promo).className}>{promoStatus(promo).label}</span>
        )}
      </div>

      <form className="admin-page" onSubmit={handleSubmit} noValidate>
        {/* ---------- 1. What kind of discount ---------- */}
        <div className="panel admin-form">
          <div className="panel-title">Discount</div>
          {textInput("name", "Name (shown to customers)", "Welcome 10% off", "")}

          {isNew && (
            <>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="d-trigger">How it applies</label>
                  <select id="d-trigger" value={triggerType} onChange={function (e) { setTriggerType(e.target.value); }}>
                    <option value="CODE">Customer types a code</option>
                    <option value="AUTOMATIC">Automatic at checkout</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="d-type">Type</label>
                  <select id="d-type" value={discountType} onChange={function (e) { setDiscountType(e.target.value); }}>
                    <option value="PERCENT">Percentage off</option>
                    <option value="FLAT">Fixed amount off (₹)</option>
                    <option value="FREE_SHIPPING">Free shipping</option>
                    <option value="MULTI_BUY">Buy X for ₹Y (bundle)</option>
                  </select>
                </div>
              </div>

              {triggerType === "CODE" && (
                <div className="field">
                  <label htmlFor="d-code">Code</label>
                  <input id="d-code" className={inputClass("code")} value={text.code} maxLength={30} placeholder="WELCOME10"
                    onChange={function (e) { setField("code", e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "")); }} />
                  {fieldError("code")}
                </div>
              )}

              {discountType === "PERCENT" && (
                <div className="field-row">
                  {textInput("discountValue", "Percent off", "10", "")}
                  {textInput("maxDiscount", "Max discount ₹ (optional)", "200", "Cap for big orders")}
                </div>
              )}
              {discountType === "FLAT" && textInput("discountValue", "Amount off (₹)", "100", "")}
              {discountType === "MULTI_BUY" && (
                <div className="field-row">
                  {textInput("bundleQuantity", "Number of items", "2", "")}
                  {textInput("bundlePrice", "Bundle price (₹)", "500", "e.g. any 2 for ₹500")}
                </div>
              )}
            </>
          )}

          {isNew === false && (
            <div className="locked-box">
              <strong>{describePromo(promo)}</strong>
              <div className="muted small-text">
                {promo.trigger_type === "CODE" && "Code: " + promo.code}
                {promo.trigger_type === "AUTOMATIC" && "Applies automatically"}
                {" · Type, value and code can't be changed after creating (so past orders stay correct)."}
              </div>
              {promo.discount_type === "PERCENT" && textInput("maxDiscount", "Max discount ₹ (optional)", "200", "")}
            </div>
          )}
        </div>

        {/* ---------- 2. Rules ---------- */}
        <div className="panel admin-form">
          <div className="panel-title">Rules</div>
          <div className="field-row">
            {textInput("minOrderAmount", "Minimum order (₹)", "0", "0 = no minimum")}
            {textInput("priority", "Priority (0–1000)", "100", "Higher wins when offers can't combine")}
          </div>
          <div className="field-row">
            {textInput("usageLimit", "Total uses (optional)", "", "Empty = unlimited")}
            {textInput("perCustomerLimit", "Uses per customer (optional)", "", "Empty = unlimited")}
          </div>
          {checkbox("combinable", "Can combine with other offers")}
          {checkbox("firstOrderOnly", "First order only")}
          {checkbox("loggedInOnly", "Logged-in customers only")}
        </div>

        {/* ---------- 3. Products ---------- */}
        <div className="panel admin-form">
          <div className="panel-title">Applies to</div>
          <p className="muted small-text">Nothing ticked under "Only these" = all products.</p>
          <div className="field-row">
            <div>
              <strong className="small-text">Only these categories</strong>
              {categories.map(function (category: any) {
                return (
                  <label key={category.id} className="checkbox-row">
                    <input type="checkbox" checked={includeIds.includes(category.id)}
                      onChange={function () { setIncludeIds(toggleId(includeIds, category.id)); }} />
                    {category.name}
                  </label>
                );
              })}
            </div>
            <div>
              <strong className="small-text">Exclude categories</strong>
              {categories.map(function (category: any) {
                return (
                  <label key={category.id} className="checkbox-row">
                    <input type="checkbox" checked={excludeIds.includes(category.id)}
                      onChange={function () { setExcludeIds(toggleId(excludeIds, category.id)); }} />
                    {category.name}
                  </label>
                );
              })}
            </div>
          </div>
          {fieldError("categories")}
        </div>

        {/* ---------- 4. Dates + status ---------- */}
        <div className="panel admin-form">
          <div className="panel-title">Active dates</div>
          <div className="field-row">
            {isNew && (
              <div className="field">
                <label htmlFor="d-start">Starts (optional)</label>
                <input id="d-start" type="datetime-local" value={text.startsAt}
                  onChange={function (e) { setField("startsAt", e.target.value); }} />
                <div className="field-hint">Empty = starts now</div>
              </div>
            )}
            {isNew === false && (
              <div className="field">
                <label>Started</label>
                <div className="muted">{formatDate(promo.starts_at)}</div>
              </div>
            )}
            <div className="field">
              <label htmlFor="d-end">Ends (optional)</label>
              <input id="d-end" type="datetime-local" className={inputClass("endsAt")} value={text.endsAt}
                onChange={function (e) { setField("endsAt", e.target.value); }} />
              <div className="field-hint">Empty = no end date</div>
              {fieldError("endsAt")}
            </div>
          </div>
          {isNew === false && checkbox("isActive", "Discount is turned on")}
        </div>

        {formError !== "" && <div className="form-error">{formError}</div>}
        {message !== "" && <div className="form-success">{message}</div>}

        <div className="form-actions">
          <button type="submit" className="button primary" disabled={saving}>
            {saving && "Saving…"}
            {saving === false && isNew && "Create discount"}
            {saving === false && isNew === false && "Save changes"}
          </button>
          <Link to="/admin/discounts" className="button">Cancel</Link>
        </div>
      </form>

      {/* ---------- Usage (edit only) ---------- */}
      {isNew === false && (
        <div className="panel">
          <div className="panel-title">Used {promo.used_count} times</div>
          {redemptions.length === 0 && <p className="muted">No orders have used this discount yet.</p>}
          {redemptions.length > 0 && (
            <table className="admin-table">
              <thead>
                <tr><th>Order</th><th>Customer</th><th>Date</th><th className="num">Discount</th></tr>
              </thead>
              <tbody>
                {redemptions.map(function (row: any, index: number) {
                  const orderNumber = pick(row, ["order_number", "orderNumber"]);
                  const email = pick(row, ["email", "customer_email", "user_email", "guest_email", "customerEmail"]);
                  const date = pick(row, ["created_at", "redeemed_at", "createdAt"]);
                  const amount = pick(row, ["discount_amount", "discountAmount", "amount"]);
                  return (
                    <tr key={index}>
                      <td>
                        {orderNumber !== null && <Link to={"/admin/orders/" + orderNumber}>{orderNumber}</Link>}
                        {orderNumber === null && "—"}
                      </td>
                      <td>{email !== null && email}</td>
                      <td>{date !== null && formatDate(date)}</td>
                      <td className="num">{amount !== null && formatPrice(amount)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}