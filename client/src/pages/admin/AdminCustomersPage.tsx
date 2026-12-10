import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { apiRequest } from "../../lib/api";
import { formatPrice } from "../../lib/format";
import { formatDate } from "../../components/OrderDetailsView";

export default function AdminCustomersPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  function readParam(name: string, fallback: string) {
    const value = searchParams.get(name);
    if (value === null) {
      return fallback;
    }
    return value;
  }
  const search = readParam("search", "");
  const sort = readParam("sort", "newest");
  let page = Number(readParam("page", "1"));
  if (page < 1 || Number.isNaN(page)) {
    page = 1;
  }

  const [searchText, setSearchText] = useState(search);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  function updateParams(changes: Record<string, string>) {
    const next = new URLSearchParams(searchParams);
    const keys = Object.keys(changes);
    for (let i = 0; i < keys.length; i++) {
      if (changes[keys[i]] === "") {
        next.delete(keys[i]);
      } else {
        next.set(keys[i], changes[keys[i]]);
      }
    }
    setSearchParams(next);
  }

  // Search: wait until typing stops for 0.4s
  useEffect(function () {
    if (searchText === search) {
      return;
    }
    const timer = setTimeout(function () {
      updateParams({ search: searchText.trim(), page: "" });
    }, 400);
    return function () {
      clearTimeout(timer);
    };
  }, [searchText]);

  useEffect(function () {
    const controller = new AbortController();
    setLoading(true);

    const parts = ["page=" + page, "sort=" + sort];
    if (search !== "") {
      parts.push("search=" + encodeURIComponent(search));
    }

    apiRequest("/admin/customers?" + parts.join("&"), { signal: controller.signal })
      .then(function (result) {
        setData(result);
        setError("");
      })
      .catch(function (err) {
        if (controller.signal.aborted === false) {
          setError(err.message);
        }
      })
      .finally(function () {
        if (controller.signal.aborted === false) {
          setLoading(false);
        }
      });

    return function () {
      controller.abort();
    };
  }, [search, sort, page]);

  return (
    <div className="admin-page">
      <div className="page-head">
        <h1>Customers</h1>
        {data !== null && <span className="muted">{data.total} customers</span>}
      </div>

      <div className="panel admin-filters">
        <input
          type="search"
          placeholder="Search by name or email"
          value={searchText}
          onChange={function (e) { setSearchText(e.target.value); }}
        />
        <select value={sort} onChange={function (e) { updateParams({ sort: e.target.value, page: "" }); }}>
          <option value="newest">Newest first</option>
          <option value="spent">Top spenders</option>
          <option value="orders">Most orders</option>
        </select>
      </div>

      <div className="panel">
        {error !== "" && <div className="form-error">{error}</div>}

        {loading && data === null && (
          <div><div className="skeleton skeleton-line" /><div className="skeleton skeleton-line" /></div>
        )}

        {data !== null && data.customers.length === 0 && <p className="muted">No customers found.</p>}

        {data !== null && data.customers.length > 0 && (
          <table className="admin-table clickable">
            <thead>
              <tr><th>Customer</th><th className="num">Orders</th><th className="num">Total spent</th><th>Last order</th><th>Joined</th></tr>
            </thead>
            <tbody>
              {data.customers.map(function (customer: any) {
                return (
                  <tr key={customer.id} onClick={function () { navigate("/admin/customers/" + customer.id); }}>
                    <td>
                      <Link to={"/admin/customers/" + customer.id}>{customer.name}</Link>
                      {customer.role === "super_admin" && <span className="status-badge badge-hidden role-badge">Admin</span>}
                      <div className="muted small-text">{customer.email}</div>
                    </td>
                    <td className="num">{customer.orderCount}</td>
                    <td className="num">{formatPrice(customer.totalSpent)}</td>
                    <td>
                      {customer.lastOrderAt !== null && formatDate(customer.lastOrderAt)}
                      {customer.lastOrderAt === null && <span className="muted">—</span>}
                    </td>
                    <td>{formatDate(customer.joinedAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {data !== null && data.totalPages > 1 && (
          <div className="pager">
            <button className="button small" disabled={page <= 1} onClick={function () { updateParams({ page: String(page - 1) }); }}>← Prev</button>
            <span className="muted small-text">Page {page} of {data.totalPages}</span>
            <button className="button small" disabled={page >= data.totalPages} onClick={function () { updateParams({ page: String(page + 1) }); }}>Next →</button>
          </div>
        )}
      </div>
    </div>
  );
}