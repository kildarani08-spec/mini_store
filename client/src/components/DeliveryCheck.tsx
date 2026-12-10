import { useEffect, useState } from "react";
import { apiRequest } from "../lib/api";
import { deliveryRange } from "../lib/format";

function readSavedPincode() {
  try {
    const saved = localStorage.getItem("pincode");
    if (saved === null) {
      return "";
    }
    return saved;
  } catch (error) {
    return "";
  }
}

export default function DeliveryCheck() {
  const [input, setInput] = useState(readSavedPincode());
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);

  async function check(pincode: string) {
    if (/^[1-9][0-9]{5}$/.test(pincode) === false) {
      setError("Enter a valid 6-digit pincode");
      setResult(null);
      return;
    }
    setChecking(true);
    setError("");
    try {
      const data = await apiRequest("/delivery/estimate?pincode=" + pincode);
      setResult(data);
      try {
        localStorage.setItem("pincode", pincode);      // remembered for next time
      } catch (storageError) {
        // storage blocked → fine, just not remembered
      }
    } catch (err: any) {
      setError(err.message);
      setResult(null);
    } finally {
      setChecking(false);
    }
  }

  // A saved pincode → check it automatically
  useEffect(function () {
    const saved = readSavedPincode();
    if (saved !== "") {
      check(saved);
    }
  }, []);

  let buttonLabel = "Check";
  if (checking) {
    buttonLabel = "…";
  }

  return (
    <div className="info-box">
      <strong>Delivery</strong>
      <div className="promo-row" style={{ marginTop: 8 }}>
        <input className="input" placeholder="Enter pincode" maxLength={6} value={input}
          onChange={function (e) { setInput(e.target.value); }} />
        <button className="button secondary" onClick={function () { check(input.trim()); }}>{buttonLabel}</button>
      </div>
      {error !== "" && <p className="error small-text">{error}</p>}
      {result !== null && (
        <p className="small-text" style={{ marginBottom: 0 }}>
          Delivery to <strong>{result.pincode}</strong> by <strong>{deliveryRange(result.minDays, result.maxDays)}</strong>
          <span className="muted"> · {result.zone}</span>
        </p>
      )}
      {result === null && error === "" && (
        <p className="muted small-text" style={{ marginBottom: 0 }}>Enter your pincode to see the delivery date.</p>
      )}
    </div>
  );
}