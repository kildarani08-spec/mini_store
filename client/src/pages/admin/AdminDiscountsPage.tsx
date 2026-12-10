import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiRequest } from "../../lib/api";
import { promoStatus, describePromo } from "../../lib/promoDisplay";
import { formatDate } from "../../components/OrderDetailsView";

export default function AdminDiscountsPage() {
  const navigate = useNavigate();
  const [promos, setPromos] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  async function load() {
    try {
      const data = await apiRequest("/admin/promos");
      setPromos(data.promos);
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

  // Quick On/Off from the list
  async function toggle(promo: any, event: React.MouseEvent) {
    event.stopPropagation();           // don't open the edit page
    setBusyId(promo.id);
    try {
      await apiRequest("/admin/promos/" + promo.id, {
        method: "PATCH",
        body: { isActive: promo.is_active === false }
      });
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="admin-page">
      <div className="page-head">
        <h1>Discounts</h1>
        <Link to="/admin/discounts/new" className="button primary">+ Create discount</Link>
      </div>

      <div className="panel">
        {error !== "" && <div className="form-error">{error}</div>}
        {loading && <div><div className="skeleton skeleton-line" /><div className="skeleton skeleton-line" /></div>}
        {loading === false && promos.length === 0 && <p className="muted">No discounts yet.</p>}

        {promos.length > 0 && (
          <table className="admin-table clickable">
            <thead>
              <tr><th>Discount</th><th>Offer</th><th>Status</th><th className="num">Used</th><th>Dates</th><th></th></tr>
            </thead>
            <tbody>
              {promos.map(function (promo: any) {
                const status = promoStatus(promo);

                let usedText = promo.used_count + " / ∞";
                if (promo.usage_limit !== null) {
                  usedText = promo.used_count + " / " + promo.usage_limit;
                }

                let dateText = "From " + formatDate(promo.starts_at);
                if (promo.ends_at !== null) {
                  dateText = dateText + " to " + formatDate(promo.ends_at);
                } else {
                  dateText = dateText + " · no end";
                }

                let toggleText = "Turn off";
                if (promo.is_active === false) {
                  toggleText = "Turn on";
                }

                return (
                  <tr key={promo.id} onClick={function () { navigate("/admin/discounts/" + promo.id); }}>
                    <td>
                      <Link to={"/admin/discounts/" + promo.id}>{promo.name}</Link>
                      <div>
                        {promo.trigger_type === "CODE" && <span className="code-badge">{promo.code}</span>}
                        {promo.trigger_type === "AUTOMATIC" && <span className="muted small-text">Automatic</span>}
                      </div>
                    </td>
                    <td>{describePromo(promo)}</td>
                    <td><span className={"status-badge " + status.className}>{status.label}</span></td>
                    <td className="num">{usedText}</td>
                    <td className="small-text">{dateText}</td>
                    <td>
                      <button className="button small" disabled={busyId === promo.id}
                        onClick={function (e) { toggle(promo, e); }}>
                        {toggleText}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}