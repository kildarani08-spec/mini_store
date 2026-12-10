import { useEffect, useState } from "react";
import { apiRequest } from "../../lib/api";
import { imageUrl } from "../../lib/format";
import { bannerStatus } from "../../lib/promoDisplay";
import { Link, NavLink, useNavigate } from "react-router-dom";

export default function AdminContentPage() {
  const navigate = useNavigate();
  const [banners, setBanners] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  async function load() {
    try {
      const data = await apiRequest("/admin/banners");
      setBanners(data.banners);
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

  async function toggle(banner: any, event: React.MouseEvent) {
    event.stopPropagation();
    setBusyId(banner.id);
    try {
      await apiRequest("/admin/banners/" + banner.id, { method: "PATCH", body: { isActive: banner.is_active === false } });
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  function renderGroup(placement: string, heading: string, hint: string) {
    const rows = [];
    for (let i = 0; i < banners.length; i++) {
      if (banners[i].placement === placement) {
        rows.push(banners[i]);
      }
    }
    return (
      <div className="panel">
        <div className="panel-head">
          <div>
            <div className="panel-title">{heading}</div>
            <div className="muted small-text">{hint}</div>
          </div>
          <Link to={"/admin/content/banners/new?placement=" + placement} className="button small primary">+ Add</Link>
        </div>
        {rows.length === 0 && <p className="muted">Nothing here yet.</p>}
        {rows.length > 0 && (
          <table className="admin-table clickable">
            <thead>
              <tr><th></th><th>Text</th><th>Link</th><th>Linked promo</th><th>Status</th><th className="num">Priority</th><th></th></tr>
            </thead>
            <tbody>
              {rows.map(function (banner: any) {
                const status = bannerStatus(banner);
                let toggleText = "Turn off";
                if (banner.is_active === false) {
                  toggleText = "Turn on";
                }
                return (
                  <tr key={banner.id} onClick={function () { navigate("/admin/content/banners/" + banner.id); }}>
                    <td className="thumb-cell">
                      {placement === "HERO" && banner.image_path !== null && <img src={imageUrl(banner.image_path)} alt="" className="banner-thumb" />}
                    </td>
                    <td>
                      {banner.highlight !== null && <em className="muted small-text">{banner.highlight} </em>}
                      {banner.title !== null && <strong>{banner.title}</strong>}
                      <div className="small-text">{banner.message}</div>
                    </td>
                    <td className="small-text">
                      {banner.link_url !== null && banner.link_label + " → " + banner.link_url}
                    </td>
                    <td className="small-text">
                      {banner.promotion_name !== null && banner.promotion_name}
                      {banner.promotion_name === null && <span className="muted">—</span>}
                    </td>
                    <td><span className={"status-badge " + status.className}>{status.label}</span></td>
                    <td className="num">{banner.priority}</td>
                    <td>
                      <button className="button small" disabled={busyId === banner.id} onClick={function (e) { toggle(banner, e); }}>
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
    );
  }

  return (
    <div className="admin-page">
      <div className="page-head">
        <h1>Content</h1>
      </div>
      <div className="admin-tabs">
        <NavLink to="/admin/content" end className="admin-tab">Banners</NavLink>
        <NavLink to="/admin/content/collections" className="admin-tab">Collections</NavLink>
      </div>
      {error !== "" && <div className="form-error">{error}</div>}
      {loading && <div className="panel"><div className="skeleton skeleton-line" /></div>}

      {loading === false && renderGroup("TOP_STRIP", "Top strip", "Short messages above the header. Up to 4 live ones rotate.")}
      {loading === false && renderGroup("HERO", "Home page hero slides", "Big slides on the home page. Need a title and an image.")}
    </div>
  );
}