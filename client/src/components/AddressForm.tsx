import { useRef, useState } from "react";
import { apiRequest } from "../lib/api";

const FIELD_ORDER = ["name", "phone", "line1", "line2", "pincode", "city", "state"];

type Props = {
  address: any | null;        // null = add new, object = edit
  onSaved: () => void;
  onCancel: () => void;
};

function copyRecord(source: Record<string, any>) {
  const copy: Record<string, any> = {};
  const keys = Object.keys(source);
  for (let i = 0; i < keys.length; i++) {
    copy[keys[i]] = source[keys[i]];
  }
  return copy;
}

function readValue(address: any, field: string) {
  if (address === null) {
    return "";
  }
  const value = address[field];
  if (value === null || value === undefined) {
    return "";
  }
  return String(value);
}

function validateField(field: string, value: string, manualCityState: boolean) {
  const clean = value.trim();
  if (field === "name") {
    if (clean.length < 2) {
      return "Enter the full name";
    }
  }
  if (field === "phone") {
    if (/^[0-9]{10}$/.test(clean) === false) {
      return "Enter a 10-digit mobile number";
    }
  }
  if (field === "line1") {
    if (clean === "") {
      return "Enter house number and street";
    }
  }
  if (field === "pincode") {
    if (/^[0-9]{6}$/.test(clean) === false) {
      return "Enter a 6-digit pincode";
    }
  }
  if (field === "city" || field === "state") {
    if (clean === "") {
      if (manualCityState) {
        if (field === "city") {
          return "Enter the city";
        }
        return "Enter the state";
      }
      return "Enter a valid pincode to fill this";
    }
  }
  return "";
}

export default function AddressForm(props: Props) {
  const isEdit = props.address !== null;

  // Start values (empty for add, saved values for edit)
  const startValues: Record<string, string> = {};
  for (let i = 0; i < FIELD_ORDER.length; i++) {
    startValues[FIELD_ORDER[i]] = readValue(props.address, FIELD_ORDER[i]);
  }

  // Editing → city/state already came from a checked pincode
  let startPinStatus = "idle";
  if (isEdit) {
    startPinStatus = "ok";
  }

  const [values, setValues] = useState<Record<string, string>>(startValues);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [pinStatus, setPinStatus] = useState(startPinStatus); // idle | checking | ok | manual
  const [pinHint, setPinHint] = useState("");
  const [makeDefault, setMakeDefault] = useState(false);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  function setOne(field: string, value: string) {
    setValues(function (previous) {
      const copy = copyRecord(previous);
      copy[field] = value;
      return copy;
    });
  }

  function setError(field: string, message: string) {
    setErrors(function (previous) {
      const copy = copyRecord(previous);
      copy[field] = message;
      return copy;
    });
  }

  function markTouched(field: string) {
    setTouched(function (previous) {
      const copy = copyRecord(previous);
      copy[field] = true;
      return copy;
    });
  }

  function handleChange(field: string, raw: string) {
    let value = raw;
    // Digits only for phone and pincode
    if (field === "phone" || field === "pincode") {
      value = raw.replace(/[^0-9]/g, "");
    }
    setOne(field, value);

    if (touched[field] === true) {
      setError(field, validateField(field, value, pinStatus === "manual"));
    }

    // Pincode changed → old city/state are no longer valid
    if (field === "pincode") {
      setOne("city", "");
      setOne("state", "");
      setPinHint("");
      setPinStatus("idle");
      if (value.length === 6) {
        lookupPincode(value);
      }
    }
  }

  function handleBlur(field: string) {
    markTouched(field);
    setError(field, validateField(field, values[field], pinStatus === "manual"));
  }

  // 560037 → Bengaluru Urban, Karnataka (locked)
  async function lookupPincode(pincode: string) {
    setPinStatus("checking");
    setPinHint("Checking pincode…");
    try {
      const data = await apiRequest("/delivery/estimate?pincode=" + pincode);
      setOne("city", data.city);
      setOne("state", data.state);
      setError("pincode", "");
      setError("city", "");
      setError("state", "");
      setPinHint("");
      setPinStatus("ok");
    } catch (err: any) {
      markTouched("pincode");
      if (err.status === 404) {
        setError("pincode", "This pincode doesn't exist. Please check it.");
        setPinStatus("idle");
      } else if (err.status === 422) {
        setError("pincode", "Sorry, we don't deliver to this pincode yet.");
        setPinStatus("idle");
      } else {
        // Lookup service down → let the customer type city/state
        setPinHint("Couldn't verify the pincode right now. Please enter city and state.");
        setPinStatus("manual");
      }
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setFormError("");

    if (pinStatus === "checking") {
      setFormError("Please wait, checking the pincode…");
      return;
    }

    // Validate every field, mark all touched
    const allErrors: Record<string, string> = {};
    const allTouched: Record<string, boolean> = {};
    let firstBad = "";
    for (let i = 0; i < FIELD_ORDER.length; i++) {
      const field = FIELD_ORDER[i];
      const message = validateField(field, values[field], pinStatus === "manual");
      allErrors[field] = message;
      allTouched[field] = true;
      if (message !== "" && firstBad === "") {
        firstBad = field;
      }
    }
    // Keep a pincode error from the lookup (e.g. "doesn't exist")
    if (errors.pincode !== undefined && errors.pincode !== "" && allErrors.pincode === "") {
      allErrors.pincode = errors.pincode;
      if (firstBad === "") {
        firstBad = "pincode";
      }
    }
    setErrors(allErrors);
    setTouched(allTouched);

    if (firstBad !== "") {
      const input = inputRefs.current[firstBad];
      if (input !== null && input !== undefined) {
        input.focus();
      }
      return;
    }

    const body: Record<string, any> = {
      name: values.name.trim(),
      phone: values.phone.trim(),
      line1: values.line1.trim(),
      line2: values.line2.trim(),
      city: values.city.trim(),
      state: values.state.trim(),
      pincode: values.pincode.trim()
    };

    setSaving(true);
    try {
      if (isEdit) {
        await apiRequest("/addresses/" + props.address.id, { method: "PATCH", body: body });
      } else {
        body.isDefault = makeDefault;
        await apiRequest("/addresses", { method: "POST", body: body });
      }
      props.onSaved();
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  // One input with label + red error
  function renderInput(field: string, label: string, options: { placeholder?: string; maxLength?: number; inputMode?: "numeric"; readOnly?: boolean }) {
    let hasError = false;
    if (touched[field] === true && errors[field] !== undefined && errors[field] !== "") {
      hasError = true;
    }
    let className = "";
    if (hasError) {
      className = "invalid";
    }
    return (
      <div className="field">
        <label htmlFor={"addr-" + field}>{label}</label>
        <input
          id={"addr-" + field}
          ref={function (element) { inputRefs.current[field] = element; }}
          className={className}
          value={values[field]}
          placeholder={options.placeholder}
          maxLength={options.maxLength}
          inputMode={options.inputMode}
          readOnly={options.readOnly}
          onChange={function (e) { handleChange(field, e.target.value); }}
          onBlur={function () { handleBlur(field); }}
        />
        {hasError && <div className="field-error">{errors[field]}</div>}
      </div>
    );
  }

  let cityStateLocked = true;
  if (pinStatus === "manual") {
    cityStateLocked = false;
  }

  let title = "Add a new address";
  if (isEdit) {
    title = "Edit address";
  }

  return (
    <form className="panel address-form" onSubmit={handleSubmit} noValidate>
      <h3 className="summary-title">{title}</h3>

      <div className="field-row">
        {renderInput("name", "Full name", { placeholder: "Priya Sharma" })}
        {renderInput("phone", "Mobile number", { placeholder: "10-digit number", maxLength: 10, inputMode: "numeric" })}
      </div>

      {renderInput("line1", "House no., building, street", { placeholder: "46, 1st Main, 6th Cross" })}
      {renderInput("line2", "Area, landmark (optional)", { placeholder: "Near city park" })}

      <div className="field-row three">
        <div>
          {renderInput("pincode", "Pincode", { placeholder: "560037", maxLength: 6, inputMode: "numeric" })}
          {pinHint !== "" && <div className="field-hint">{pinHint}</div>}
        </div>
        {renderInput("city", "City", { readOnly: cityStateLocked })}
        {renderInput("state", "State", { readOnly: cityStateLocked })}
      </div>

      {isEdit === false && (
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={makeDefault}
            onChange={function (e) { setMakeDefault(e.target.checked); }}
          />
          Make this my default address
        </label>
      )}

      {formError !== "" && <div className="form-error">{formError}</div>}

      <div className="form-actions">
        <button type="submit" className="button primary" disabled={saving}>
          {saving && "Saving…"}
          {saving === false && "Save address"}
        </button>
        <button type="button" className="button" onClick={props.onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  );
}