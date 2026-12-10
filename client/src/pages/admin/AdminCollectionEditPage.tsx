import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { apiRequest } from "../../lib/api";
import { formatPrice, imageUrl } from "../../lib/format";

// "New Arrivals 2026!" → "new-arrivals-2026"
function slugify(text: string) {
    return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").substring(0, 60);
}

export default function AdminCollectionEditPage() {
    const params = useParams();
    const navigate = useNavigate();
    const isNew = params.id === "new";

    const [collection, setCollection] = useState<any>(null);
    const [categories, setCategories] = useState<any[]>([]);
    const [loadError, setLoadError] = useState("");

    const [title, setTitle] = useState("");
    const [slug, setSlug] = useState("");
    const [slugTouched, setSlugTouched] = useState(false);
    const [description, setDescription] = useState("");
    const [ruleType, setRuleType] = useState("MANUAL");
    const [categoryId, setCategoryId] = useState("");
    const [newestLimit, setNewestLimit] = useState("8");
    const [isActive, setIsActive] = useState(true);
    const [showInMenu, setShowInMenu] = useState(true);
    const [menuPosition, setMenuPosition] = useState("10");
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [formError, setFormError] = useState("");
    const [message, setMessage] = useState("");
    const [saving, setSaving] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);

    // Product picker (MANUAL)
    const [search, setSearch] = useState("");
    const [results, setResults] = useState<any[]>([]);
    const [productError, setProductError] = useState("");
    const [busy, setBusy] = useState(false);

    async function load() {
        const data = await apiRequest("/admin/collections/" + params.id);
        setCollection(data);
        setTitle(data.title);
        setSlug(data.slug);
        let text = "";
        if (data.description !== null) {
            text = data.description;
        }
        setDescription(text);
        setRuleType(data.rule_type);
        let category = "";
        if (data.category_id !== null) {
            category = String(data.category_id);
        }
        setCategoryId(category);
        let limit = "8";
        if (data.newest_limit !== null) {
            limit = String(data.newest_limit);
        }
        setNewestLimit(limit);
        setIsActive(data.is_active);
        setShowInMenu(data.show_in_menu);
        setMenuPosition(String(data.menu_position));
    }

    useEffect(function () {
        apiRequest("/admin/collection-categories")
            .then(function (data) { setCategories(data.categories); })
            .catch(function () { setCategories([]); });
        if (isNew === false) {
            load().catch(function (err) { setLoadError(err.message); });
        }
    }, [params.id]);

    // Product search (waits 0.3s after typing)
    useEffect(function () {
        if (search.trim().length < 2) {
            setResults([]);
            return;
        }
        const timer = setTimeout(function () {
            apiRequest("/admin/products?limit=8&search=" + encodeURIComponent(search.trim()))
                .then(function (data) { setResults(data.products); })
                .catch(function () { setResults([]); });
        }, 300);
        return function () {
            clearTimeout(timer);
        };
    }, [search]);

    function handleTitle(value: string) {
        setTitle(value);
        if (isNew && slugTouched === false) {
            setSlug(slugify(value));       // auto-fill the link until the admin edits it
        }
    }

    function validate() {
        const next: Record<string, string> = {};
        if (title.trim().length < 2) {
            next.title = "Enter a title";
        }
        if (isNew && /^[a-z0-9-]{1,60}$/.test(slug) === false) {
            next.slug = "Lowercase letters, numbers and dashes";
        }
        if (ruleType === "CATEGORY" && categoryId === "") {
            next.categoryId = "Choose a category";
        }
        const limit = Number(newestLimit);
        if (ruleType === "NEWEST" && (Number.isInteger(limit) === false || limit < 1 || limit > 48)) {
            next.newestLimit = "1 to 48";
        }
        const position = Number(menuPosition);
        if (Number.isInteger(position) === false || position < 0 || position > 99) {
            next.menuPosition = "0 to 99";
        }
        setErrors(next);
        return Object.keys(next).length === 0;
    }

    async function handleSubmit(event: React.FormEvent) {
        event.preventDefault();
        setFormError("");
        setMessage("");
        if (validate() === false) {
            return;
        }

        let category: number | null = null;
        if (ruleType === "CATEGORY") {
            category = Number(categoryId);
        }
        let limit: number | null = null;
        if (ruleType === "NEWEST") {
            limit = Number(newestLimit);
        }
        let text: string | null = null;
        if (description.trim() !== "") {
            text = description.trim();
        }
        const body: Record<string, any> = {
            title: title.trim(),
            description: text,
            ruleType: ruleType,
            categoryId: category,
            newestLimit: limit,
            isActive: isActive,
            showInMenu: showInMenu,
            menuPosition: Number(menuPosition)
        };

        setSaving(true);
        try {
            if (isNew) {
                body.slug = slug;
                const result = await apiRequest("/admin/collections", { method: "POST", body: body });
                navigate("/admin/content/collections/" + result.id);
            } else {
                await apiRequest("/admin/collections/" + params.id, { method: "PATCH", body: body });
                await load();
                setMessage("Saved");
            }
        } catch (err: any) {
            setFormError(err.message);
        } finally {
            setSaving(false);
        }
    }

    async function removeCollection() {
        try {
            await apiRequest("/admin/collections/" + params.id, { method: "DELETE" });
            navigate("/admin/content/collections");
        } catch (err: any) {
            setFormError(err.message);
        }
    }

    async function productAction(work: () => Promise<any>) {
        setProductError("");
        setBusy(true);
        try {
            await work();
            await load();
        } catch (err: any) {
            setProductError(err.message);
        } finally {
            setBusy(false);
        }
    }

    function addProduct(productId: number) {
        productAction(function () {
            return apiRequest("/admin/collections/" + params.id + "/products", { method: "POST", body: { productId: productId } });
        });
        setSearch("");
    }

    function removeProduct(productId: number) {
        productAction(function () {
            return apiRequest("/admin/collections/" + params.id + "/products/" + productId, { method: "DELETE" });
        });
    }

    // Swap with the neighbour, then save the whole new order
    function move(index: number, direction: number) {
        const ids: number[] = [];
        for (let i = 0; i < collection.products.length; i++) {
            ids.push(collection.products[i].id);
        }
        const target = index + direction;
        if (target < 0 || target >= ids.length) {
            return;
        }
        const temp = ids[index];
        ids[index] = ids[target];
        ids[target] = temp;
        productAction(function () {
            return apiRequest("/admin/collections/" + params.id + "/products/order", { method: "PUT", body: { productIds: ids } });
        });
    }

    if (loadError !== "") {
        return (
            <div className="admin-page">
                <Link to="/admin/content/collections" className="back-link">← Collections</Link>
                <div className="form-error">{loadError}</div>
            </div>
        );
    }
    if (isNew === false && collection === null) {
        return <div className="panel"><div className="skeleton skeleton-line" /></div>;
    }

    let heading = "Create collection";
    if (isNew === false) {
        heading = collection.title;
    }

    return (
        <div className="admin-page">
            <Link to="/admin/content/collections" className="back-link">← Collections</Link>
            <div className="page-head">
                <h1>{heading}</h1>
                {isNew === false && (
                    <a href={"/collections/" + collection.slug} target="_blank" rel="noreferrer" className="button small">View in shop ↗</a>
                )}
            </div>

            <form className="panel admin-form" onSubmit={handleSubmit} noValidate>
                <div className="field-row">
                    <div className="field">
                        <label htmlFor="c-title">Title</label>
                        <input id="c-title" className={errors.title !== undefined ? "invalid" : ""} value={title} maxLength={80}
                            onChange={function (e) { handleTitle(e.target.value); }} />
                        {errors.title !== undefined && <div className="field-error">{errors.title}</div>}
                    </div>
                    <div className="field">
                        <label htmlFor="c-slug">Link</label>
                        {isNew && (
                            <input id="c-slug" className={errors.slug !== undefined ? "invalid" : ""} value={slug} maxLength={60}
                                onChange={function (e) { setSlugTouched(true); setSlug(e.target.value.toLowerCase()); }} />
                        )}
                        {isNew === false && <div className="muted">/collections/{slug} (can't change, links use it)</div>}
                        {isNew && <div className="field-hint">/collections/{slug}</div>}
                        {errors.slug !== undefined && <div className="field-error">{errors.slug}</div>}
                    </div>
                </div>

                <div className="field">
                    <label htmlFor="c-desc">Description (optional)</label>
                    <input id="c-desc" value={description} maxLength={300} onChange={function (e) { setDescription(e.target.value); }} />
                </div>

                <div className="field-row">
                    <div className="field">
                        <label htmlFor="c-type">Products</label>
                        <select id="c-type" value={ruleType} onChange={function (e) { setRuleType(e.target.value); }}>
                            <option value="MANUAL">Hand-picked</option>
                            <option value="CATEGORY">All products in a category (automatic)</option>
                            <option value="NEWEST">Newest products (automatic)</option>
                        </select>
                    </div>
                    {ruleType === "CATEGORY" && (
                        <div className="field">
                            <label htmlFor="c-cat">Category</label>
                            <select id="c-cat" className={errors.categoryId !== undefined ? "invalid" : ""} value={categoryId}
                                onChange={function (e) { setCategoryId(e.target.value); }}>
                                <option value="">Choose…</option>
                                {categories.map(function (category: any) {
                                    let label = category.name + " (all)";
                                    if (category.parent_name !== null) {
                                        label = category.parent_name + " › " + category.name;
                                    }
                                    return <option key={category.id} value={category.id}>{label}</option>;
                                })}
                            </select>
                            {errors.categoryId !== undefined && <div className="field-error">{errors.categoryId}</div>}
                        </div>
                    )}
                    {ruleType === "NEWEST" && (
                        <div className="field">
                            <label htmlFor="c-limit">How many</label>
                            <input id="c-limit" className={errors.newestLimit !== undefined ? "invalid" : ""} value={newestLimit} inputMode="numeric"
                                onChange={function (e) { setNewestLimit(e.target.value.replace(/[^0-9]/g, "")); }} />
                            {errors.newestLimit !== undefined && <div className="field-error">{errors.newestLimit}</div>}
                        </div>
                    )}
                </div>

                <label className="checkbox-row">
                    <input type="checkbox" checked={isActive} onChange={function (e) { setIsActive(e.target.checked); }} />
                    Collection is live
                </label>
                <div className="field-row">
                    <label className="checkbox-row">
                        <input type="checkbox" checked={showInMenu} onChange={function (e) { setShowInMenu(e.target.checked); }} />
                        Show in shop menu
                    </label>
                    {showInMenu && (
                        <div className="field">
                            <label htmlFor="c-pos">Menu position (1 = first)</label>
                            <input id="c-pos" className={errors.menuPosition !== undefined ? "invalid" : ""} value={menuPosition} inputMode="numeric"
                                onChange={function (e) { setMenuPosition(e.target.value.replace(/[^0-9]/g, "")); }} />
                            {errors.menuPosition !== undefined && <div className="field-error">{errors.menuPosition}</div>}
                        </div>
                    )}
                </div>
                {formError !== "" && <div className="form-error">{formError}</div>}
                {message !== "" && <div className="form-success">{message}</div>}

                <div className="form-actions">
                    <button type="submit" className="button primary" disabled={saving}>
                        {saving && "Saving…"}
                        {saving === false && isNew && "Create"}
                        {saving === false && isNew === false && "Save changes"}
                    </button>
                    {isNew === false && confirmDelete === false && (
                        <button type="button" className="button danger-outline" onClick={function () { setConfirmDelete(true); }}>Delete</button>
                    )}
                    {confirmDelete && (
                        <>
                            <span className="small-text">Menu links to this page will break.</span>
                            <button type="button" className="button danger" onClick={removeCollection}>Yes, delete</button>
                            <button type="button" className="button" onClick={function () { setConfirmDelete(false); }}>No</button>
                        </>
                    )}
                </div>
            </form>

            {/* Products */}
            {isNew === false && (
                <div className="panel">
                    <div className="panel-title">Products ({collection.products.length})</div>

                    {collection.rule_type !== "MANUAL" && (
                        <p className="muted small-text">Automatic: this list updates by itself. Hidden products don't show in the shop.</p>
                    )}

                    {collection.rule_type === "MANUAL" && (
                        <div className="picker">
                            <input placeholder="Search products to add…" value={search} onChange={function (e) { setSearch(e.target.value); }} />
                            {results.length > 0 && (
                                <div className="picker-results">
                                    {results.map(function (product: any) {
                                        return (
                                            <button type="button" key={product.id} className="picker-item" disabled={busy}
                                                onClick={function () { addProduct(product.id); }}>
                                                {product.thumbnail !== null && <img src={imageUrl(product.thumbnail)} alt="" />}
                                                <span>{product.name}</span>
                                                <span className="muted small-text">+ Add</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}

                    {productError !== "" && <div className="form-error">{productError}</div>}

                    {collection.products.length === 0 && <p className="muted">No products yet.</p>}
                    {collection.products.map(function (product: any, index: number) {
                        return (
                            <div key={product.id} className="collection-row">
                                {product.thumbnail !== null && <img src={imageUrl(product.thumbnail)} alt="" className="product-thumb" />}
                                <div className="collection-row-name">
                                    <Link to={"/admin/products/" + product.id}>{product.name}</Link>
                                    <div className="muted small-text">
                                        {formatPrice(product.price)}
                                        {product.is_active === false && " · Hidden (not shown in shop)"}
                                    </div>
                                </div>
                                {collection.rule_type === "MANUAL" && (
                                    <div className="row-actions">
                                        <button type="button" className="button small" disabled={busy || index === 0} onClick={function () { move(index, -1); }}>↑</button>
                                        <button type="button" className="button small" disabled={busy || index === collection.products.length - 1} onClick={function () { move(index, 1); }}>↓</button>
                                        <button type="button" className="link-button danger-text" disabled={busy} onClick={function () { removeProduct(product.id); }}>Remove</button>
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