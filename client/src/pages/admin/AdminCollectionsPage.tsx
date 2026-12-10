import { useEffect, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { apiRequest } from "../../lib/api";

const TYPE_LABEL: Record<string, string> = {
  MANUAL: "Hand-picked",
  CATEGORY: "Category (automatic)",
  NEWEST: "Newest (automatic)"
};

export default function AdminCollectionsPage() {
  const navigate = useNavigate();
  const [collections, setCollections] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(function () {
    apiRequest("/admin/collections")
      .then(function (data) { setCollections(data.collections); })
      .catch(function (err) { setError(err.message); })
      .finally(function () { setLoading(false); });
  }, []);

  return (
    <div className="admin-page">
      <div className="page-head">
        <h1>Content</h1>
        <Link to="/admin/content/collections/new" className="button primary">+ Create collection</Link>
      </div>
      <div className="admin-tabs">
        <NavLink to="/admin/content" end className="admin-tab">Banners</NavLink>
        <NavLink to="/admin/content/collections" className="admin-tab">Collections</NavLink>
      </div>

      <div className="panel">
        {error !== "" && <div className="form-error">{error}</div>}
        {loading && <div className="skeleton skeleton-line" />}
        {loading === false && collections.length > 0 && (
          <table className="admin-table clickable">
            <thead>
              <tr><th>Collection</th><th>Link</th><th>Type</th><th>Products</th><th>Status</th></tr>
            </thead>
            <tbody>
              {collections.map(function (collection: any) {
                let rule = TYPE_LABEL[collection.rule_type];
                let products = collection.manual_count + " picked";
                if (collection.rule_type === "CATEGORY") {
                  products = "All in " + collection.category_name;
                } else if (collection.rule_type === "NEWEST") {
                  products = "Latest " + collection.newest_limit;
                }
                let statusClass = "status-badge badge-hidden";
                let statusText = "Off";
                if (collection.is_active) {
                  statusClass = "status-badge badge-active";
                  statusText = "Live";
                }
                return (
                  <tr key={collection.id} onClick={function () { navigate("/admin/content/collections/" + collection.id); }}>
                    <td><Link to={"/admin/content/collections/" + collection.id}>{collection.title}</Link></td>
                    <td className="small-text muted">/collections/{collection.slug}</td>
                    <td>{rule}</td>
                    <td>{products}</td>
                    <td>
                      <span className={statusClass}>{statusText}</span>
                      {collection.show_in_menu && <span className="muted small-text"> · Menu #{collection.menu_position}</span>}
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