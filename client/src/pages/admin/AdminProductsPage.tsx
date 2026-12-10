import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { apiRequest } from "../../lib/api";
import { formatPrice, imageUrl } from "../../lib/format";

export default function AdminProductsPage() {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();

    // Filters live in the URL → refresh / back button keep them
    function readParam(name: string) {
        const value = searchParams.get(name);
        if (value === null) {
            return "";
        }
        return value;
    }
    const search = readParam("search");
    const categoryId = readParam("categoryId");
    const status = readParam("status");
    let page = Number(readParam("page"));
    if (page < 1 || Number.isNaN(page)) {
        page = 1;
    }

    const [searchText, setSearchText] = useState(search);
    const [categories, setCategories] = useState<any[]>([]);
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

    // Categories for the filter dropdown (once)
    useEffect(function () {
        apiRequest("/admin/categories")
            .then(function (result) {
                setCategories(result.categories);
            })
            .catch(function () {
                setCategories([]);
            });
    }, []);

    // Search box: wait until typing stops for 0.4s, then update the URL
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

    // Load the list whenever a filter changes
    useEffect(function () {
        const controller = new AbortController();
        setLoading(true);

        const parts = ["page=" + page, "limit=20"];
        if (search !== "") {
            parts.push("search=" + encodeURIComponent(search));
        }
        if (categoryId !== "") {
            parts.push("categoryId=" + categoryId);
        }
        if (status !== "") {
            parts.push("status=" + status);
        }

        apiRequest("/admin/products?" + parts.join("&"), { signal: controller.signal })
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
    }, [search, categoryId, status, page]);

    return (
        <div className="admin-page">
            <div className="page-head">
                <h1>Products</h1>
                <Link to="/admin/products/new" className="button primary">+ Add product</Link>
            </div>

            <div className="panel admin-filters">
                <input
                    type="search"
                    placeholder="Search by name or SKU"
                    value={searchText}
                    onChange={function (e) { setSearchText(e.target.value); }}
                />
                <select value={categoryId} onChange={function (e) { updateParams({ categoryId: e.target.value, page: "" }); }}>
                    <option value="">All categories</option>
                    {categories.map(function (category: any) {
                        let label = category.name;
                        if (category.parent_name !== null) {
                            label = category.parent_name + " › " + category.name;
                        }
                        return <option key={category.id} value={category.id}>{label}</option>;
                    })}
                </select>
                <select value={status} onChange={function (e) { updateParams({ status: e.target.value, page: "" }); }}>
                    <option value="">All statuses</option>
                    <option value="active">Active</option>
                    <option value="hidden">Hidden</option>
                </select>
            </div>

            <div className="panel">
                {error !== "" && <div className="form-error">{error}</div>}

                {loading && data === null && (
                    <div><div className="skeleton skeleton-line" /><div className="skeleton skeleton-line" /></div>
                )}

                {data !== null && data.products.length === 0 && <p className="muted">No products match these filters.</p>}

                {data !== null && data.products.length > 0 && (
                    <table className="admin-table clickable">
                        <thead>
                            <tr><th></th><th>Product</th><th>Category</th><th className="num">Price</th><th className="num">Stock</th><th>Status</th></tr>
                        </thead>
                        <tbody>
                            {data.products.map(function (product: any) {
                                let stockClass = "num";
                                if (product.totalStock === 0) {
                                    stockClass = "num out-of-stock";
                                }
                                let statusClass = "status-badge badge-hidden";
                                let statusText = "Hidden";
                                if (product.isActive) {
                                    statusClass = "status-badge badge-active";
                                    statusText = "Active";
                                }
                                return (
                                    <tr key={product.id} onClick={function () { navigate("/admin/products/" + product.id); }}>
                                        <td className="thumb-cell">
                                            {product.thumbnail !== null && <img src={imageUrl(product.thumbnail)} alt="" className="product-thumb" />}
                                            {product.thumbnail === null && <div className="product-thumb empty" />}
                                        </td>
                                        <td>
                                            <Link to={"/admin/products/" + product.id}>{product.name}</Link>
                                            <div className="muted small-text">{product.variantCount} variants</div>
                                        </td>
                                        <td>{product.categoryName}</td>
                                        <td className="num">{formatPrice(product.price)}</td>
                                        <td className={stockClass}>{product.totalStock}</td>
                                        <td><span className={statusClass}>{statusText}</span></td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                )}

                {data !== null && data.totalPages > 1 && (
                    <div className="pager">
                        <button className="button small" disabled={page <= 1} onClick={function () { updateParams({ page: String(page - 1) }); }}>← Prev</button>
                        <span className="muted small-text">Page {page} of {data.totalPages} · {data.total} products</span>
                        <button className="button small" disabled={page >= data.totalPages} onClick={function () { updateParams({ page: String(page + 1) }); }}>Next →</button>
                    </div>
                )}
            </div>
        </div>
    );
}