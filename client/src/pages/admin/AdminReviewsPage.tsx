import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { apiRequest } from "../../lib/api";
import { imageUrl } from "../../lib/format";
import { formatDateTime } from "./AdminOrdersPage";

const TABS = [
  { value: "PENDING", label: "Pending" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" },
  { value: "ALL", label: "All" }
];

const FIT_LABEL: Record<string, string> = {
  SMALL: "Runs small",
  TRUE: "True to size",
  LARGE: "Runs large"
};

const STATUS_CLASS: Record<string, string> = {
  PENDING: "status-badge badge-pending",
  APPROVED: "status-badge badge-active",
  REJECTED: "status-badge badge-hidden"
};

function stars(rating: number) {
  let text = "";
  for (let i = 1; i <= 5; i++) {
    if (i <= rating) {
      text = text + "★";
    } else {
      text = text + "☆";
    }
  }
  return text;
}

export default function AdminReviewsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyId, setBusyId] = useState(0);

  // Filters live in the URL (?status=PENDING&rating=1&page=2)
  let status = "PENDING";
  if (searchParams.get("status") !== null) {
    status = String(searchParams.get("status"));
  }
  let rating = "";
  if (searchParams.get("rating") !== null) {
    rating = String(searchParams.get("rating"));
  }
  let page = 1;
  if (searchParams.get("page") !== null) {
    page = Number(searchParams.get("page"));
  }

  function load() {
    let url = "/admin/reviews?status=" + status + "&page=" + page;
    if (rating !== "") {
      url = url + "&rating=" + rating;
    }
    return apiRequest(url)
      .then(function (result) { setData(result); setError(""); })
      .catch(function (err) { setError(err.message); });
  }

  useEffect(function () {
    load();
  }, [status, rating, page]);

  function changeFilter(name: string, value: string) {
    const next = new URLSearchParams(searchParams);
    if (value === "") {
      next.delete(name);
    } else {
      next.set(name, value);
    }
    next.delete("page");                 // new filter → back to page 1
    setSearchParams(next);
  }

  function goToPage(newPage: number) {
    const next = new URLSearchParams(searchParams);
    next.set("page", String(newPage));
    setSearchParams(next);
  }

  async function moderate(reviewId: number, action: string) {
    setActionError("");
    setBusyId(reviewId);
    try {
      await apiRequest("/admin/reviews/" + reviewId + "/" + action, { method: "POST" });
      await load();
    } catch (err: any) {
      setActionError(err.message);
    } finally {
      setBusyId(0);
    }
  }

  let totalPages = 1;
  if (data !== null && data.total > 0) {
    totalPages = Math.ceil(data.total / data.limit);
  }

  return (
    <div className="admin-page">
      <div className="page-head">
        <h1>Reviews</h1>
      </div>

      <div className="admin-toolbar">
        <div className="admin-tabs">
          {TABS.map(function (tab) {
            let className = "admin-tab";
            if (tab.value === status) {
              className = "admin-tab active";
            }
            let count = "";
            if (data !== null) {
              count = " (" + data.counts[tab.value] + ")";
            }
            return (
              <button key={tab.value} type="button" className={className} onClick={function () { changeFilter("status", tab.value); }}>
                {tab.label}{count}
              </button>
            );
          })}
        </div>
        <select value={rating} onChange={function (e) { changeFilter("rating", e.target.value); }}>
          <option value="">All ratings</option>
          <option value="5">5 ★</option>
          <option value="4">4 ★</option>
          <option value="3">3 ★</option>
          <option value="2">2 ★</option>
          <option value="1">1 ★</option>
        </select>
      </div>

      {error !== "" && <div className="form-error">{error}</div>}
      {actionError !== "" && <div className="form-error">{actionError}</div>}
      {data === null && error === "" && <div className="panel"><div className="skeleton skeleton-line" /></div>}

      {data !== null && data.reviews.length === 0 && (
        <div className="panel muted">No reviews here.</div>
      )}

      {data !== null && data.reviews.map(function (review: any) {
        let fit = "";
        if (review.fit !== null && FIT_LABEL[review.fit] !== undefined) {
          fit = FIT_LABEL[review.fit];
        }
        const busy = busyId === review.id;
        return (
          <div key={review.id} className="panel review-card">
            <div className="review-card-head">
              <span className="review-stars">{stars(review.rating)}</span>
              <span className={STATUS_CLASS[review.status]}>{review.status.toLowerCase()}</span>
              {review.verified_purchase && <span className="verified-badge">✓ Verified buyer</span>}
              <span className="muted small-text review-date">{formatDateTime(review.created_at)}</span>
            </div>

            {review.title !== null && <div className="review-title">{review.title}</div>}
            {review.comment !== null && <p className="review-comment">{review.comment}</p>}
            {fit !== "" && <div className="muted small-text">Fit: {fit}</div>}

            <div className="review-card-foot">
              <Link to={"/admin/products/" + review.product_id} className="review-product">
                {review.thumbnail !== null && <img src={imageUrl(review.thumbnail)} alt="" />}
                <span>{review.product_name}</span>
              </Link>
              <Link to={"/admin/customers/" + review.user_id} className="small-text">
                {review.customer_name} · {review.customer_email}
              </Link>
              <div className="row-actions">
                {review.status !== "APPROVED" && (
                  <button type="button" className="button small primary" disabled={busy}
                    onClick={function () { moderate(review.id, "approve"); }}>Approve</button>
                )}
                {review.status !== "REJECTED" && (
                  <button type="button" className="button small danger-outline" disabled={busy}
                    onClick={function () { moderate(review.id, "reject"); }}>Reject</button>
                )}
              </div>
            </div>
          </div>
        );
      })}

      {data !== null && totalPages > 1 && (
        <div className="pager">
          <button type="button" className="button small" disabled={page <= 1} onClick={function () { goToPage(page - 1); }}>← Prev</button>
          <span className="small-text">Page {page} of {totalPages}</span>
          <button type="button" className="button small" disabled={page >= totalPages} onClick={function () { goToPage(page + 1); }}>Next →</button>
        </div>
      )}
    </div>
  );
}