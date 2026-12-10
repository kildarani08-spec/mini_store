import { useEffect, useState } from "react";
import { apiRequest } from "../lib/api";
import AddressForm from "../components/AddressForm";

// Server may send isDefault or is_default
export function isDefaultAddress(address: any) {
  if (address.isDefault === true) {
    return true;
  }
  if (address.is_default === true) {
    return true;
  }
  return false;
}

export default function AddressesPage() {
  const [addresses, setAddresses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [mode, setMode] = useState("list");          // list | add | edit
  const [editing, setEditing] = useState<any>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  async function load() {
    try {
      const data = await apiRequest("/addresses");
      // Default address first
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
      setAddresses(sorted);
      setError("");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(function () {
    load();
  }, []);

  function startAdd() {
    setEditing(null);
    setMode("add");
  }

  function startEdit(address: any) {
    setEditing(address);
    setMode("edit");
  }

  function closeForm() {
    setEditing(null);
    setMode("list");
  }

  async function handleSaved() {
    closeForm();
    await load();
  }

  async function makeDefault(id: number) {
    setBusyId(id);
    try {
      await apiRequest("/addresses/" + id + "/default", { method: "POST" });
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function removeAddress(id: number) {
    setBusyId(id);
    try {
      await apiRequest("/addresses/" + id, { method: "DELETE" });
      setConfirmDeleteId(null);
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="orders-page">
        <h1>Saved addresses</h1>
        <div className="panel"><div className="skeleton skeleton-line" /><div className="skeleton skeleton-line short" /></div>
      </div>
    );
  }

  return (
    <div className="orders-page">
      <div className="page-head">
        <h1>Saved addresses</h1>
        {mode === "list" && (
          <button className="button primary" onClick={startAdd}>+ Add address</button>
        )}
      </div>

      {error !== "" && <div className="form-error">{error}</div>}

      {mode !== "list" && (
        <AddressForm address={editing} onSaved={handleSaved} onCancel={closeForm} />
      )}

      {mode === "list" && addresses.length === 0 && (
        <div className="empty-state">
          <div className="empty-icon">🏠</div>
          <h3>No saved addresses</h3>
          <p className="muted">Save an address to check out faster next time.</p>
        </div>
      )}

      {mode === "list" && addresses.length > 0 && (
        <div className="address-grid">
          {addresses.map(function (address: any) {
            const isDefault = isDefaultAddress(address);
            let cardClass = "panel address-card";
            if (isDefault) {
              cardClass = cardClass + " is-default";
            }
            let line = address.line1;
            if (address.line2 !== null && address.line2 !== undefined && address.line2 !== "") {
              line = line + ", " + address.line2;
            }
            const isBusy = busyId === address.id;

            return (
              <div key={address.id} className={cardClass}>
                {isDefault && <span className="default-badge">Default</span>}
                <p className="address-block">
                  <strong>{address.name}</strong><br />
                  {line}<br />
                  {address.city}, {address.state} {address.pincode}<br />
                  Phone: {address.phone}
                </p>

                {confirmDeleteId === address.id && (
                  <div className="confirm-row">
                    <span>Delete this address?</span>
                    <button className="button danger small" disabled={isBusy} onClick={function () { removeAddress(address.id); }}>Yes, delete</button>
                    <button className="button small" disabled={isBusy} onClick={function () { setConfirmDeleteId(null); }}>No</button>
                  </div>
                )}

                {confirmDeleteId !== address.id && (
                  <div className="address-actions">
                    <button className="link-button" onClick={function () { startEdit(address); }}>Edit</button>
                    <button className="link-button" onClick={function () { setConfirmDeleteId(address.id); }}>Delete</button>
                    {isDefault === false && (
                      <button className="link-button" disabled={isBusy} onClick={function () { makeDefault(address.id); }}>
                        {isBusy && "Saving…"}
                        {isBusy === false && "Set as default"}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}