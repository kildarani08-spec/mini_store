import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { apiRequest, apiUpload } from "../../lib/api";
import { imageUrl } from "../../lib/format";

const SIZE_SUGGESTIONS = ["S", "M", "L", "XL", "XXL", "UK 6", "UK 7", "UK 8", "UK 9", "UK 10"];
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

// "Girls Casual Shoes", "Blue", "UK 10" → "GCS-BLU-UK10"
function makeSku(name: string, color: string, size: string) {
    const words = name.trim().split(/\s+/);
    let initials = "";
    for (let i = 0; i < words.length && i < 4; i++) {
        if (words[i] !== "") {
            initials = initials + words[i].charAt(0);
        }
    }
    const colorPart = color.trim().substring(0, 3);
    const sizePart = size.replace(/\s+/g, "");
    return (initials + "-" + colorPart + "-" + sizePart).toUpperCase().replace(/[^A-Z0-9-]/g, "");
}
// Same rule as the server (lib/gst.ts): ≤ ₹2,500 before GST → 5%, else 18%
function gstPreview(priceText: string) {
    const price = Number(priceText);
    if (priceText.trim() === "" || Number.isNaN(price) || price <= 0) {
        return null;
    }
    let rate = 18;
    if (price * 100 / 105 <= 2500) {
        rate = 5;
    }
    const gst = Math.round(price * rate / (100 + rate) * 100) / 100;
    const net = Math.round((price - gst) * 100) / 100;
    return { rate: rate, gst: gst, net: net };
}
// ================= Details =================
// ================= Details =================
function DetailsForm(props: { product: any; categories: any[]; onSaved: () => void }) {
  const navigate = useNavigate();
  const isNew = props.product === null;

  let startName = "";
  let startCategory = "";
  let startPrice = "";
  let startDescription = "";
  if (isNew === false) {
    startName = props.product.name;
    startCategory = String(props.product.categoryId);
    startPrice = String(Number(props.product.price));
    startDescription = props.product.description;
  }

  const [name, setName] = useState(startName);
  const [categoryId, setCategoryId] = useState(startCategory);
  const [price, setPrice] = useState(startPrice);
  const [description, setDescription] = useState(startDescription);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  // ✨ AI
  const [aiNotes, setAiNotes] = useState("");
  const [aiWorking, setAiWorking] = useState(false);
  const [aiError, setAiError] = useState("");
  const [previousDescription, setPreviousDescription] = useState<string | null>(null);

  function validate() {
    const next: Record<string, string> = {};
    if (name.trim().length < 2) {
      next.name = "Enter a product name";
    }
    if (categoryId === "") {
      next.categoryId = "Choose a category";
    }
    const priceNumber = Number(price);
    if (price.trim() === "" || Number.isNaN(priceNumber) || priceNumber <= 0) {
      next.price = "Enter a price greater than 0";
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

    const body = {
      name: name.trim(),
      categoryId: Number(categoryId),
      price: Number(price),
      description: description.trim()
    };

    setSaving(true);
    try {
      if (isNew) {
        const result = await apiRequest("/admin/products", { method: "POST", body: body });
        navigate("/admin/products/" + result.id);
      } else {
        await apiRequest("/admin/products/" + props.product.id, { method: "PATCH", body: body });
        setMessage("Saved");
        setPreviousDescription(null);
        props.onSaved();
      }
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  // ✨ Ask the AI for a description (admin reviews it, then clicks Save)
  async function generateWithAi() {
    setAiError("");
    if (name.trim().length < 2) {
      setAiError("Enter the product name first");
      return;
    }

    // Category name for the prompt
    let categoryName: string | undefined = undefined;
    for (let i = 0; i < props.categories.length; i++) {
      if (String(props.categories[i].id) === categoryId) {
        categoryName = props.categories[i].name;
      }
    }

    // Colors + sizes from existing variants (edit page only)
    const colors: string[] = [];
    const sizes: string[] = [];
    if (isNew === false) {
      for (let i = 0; i < props.product.variants.length; i++) {
        const variant = props.product.variants[i];
        if (colors.includes(variant.color) === false) {
          colors.push(variant.color);
        }
        if (sizes.includes(variant.size) === false) {
          sizes.push(variant.size);
        }
      }
    }

    const body: Record<string, any> = { name: name.trim(), colors: colors, sizes: sizes };
    if (categoryName !== undefined) {
      body.categoryName = categoryName;
    }
    if (aiNotes.trim() !== "") {
      body.notes = aiNotes.trim();
    }

    setAiWorking(true);
    try {
      const result = await apiRequest("/admin/ai/product-description", { method: "POST", body: body });
      const bulletLines: string[] = [];
      for (let i = 0; i < result.highlights.length; i++) {
        bulletLines.push("• " + result.highlights[i]);
      }
      setPreviousDescription(description);           // keep old text for Undo
      setDescription(result.description + "\n\n" + bulletLines.join("\n"));
    } catch (err: any) {
      setAiError(err.message);
    } finally {
      setAiWorking(false);
    }
  }

  function undoAi() {
    if (previousDescription !== null) {
      setDescription(previousDescription);
      setPreviousDescription(null);
    }
  }

  function inputClass(field: string) {
    if (errors[field] !== undefined) {
      return "invalid";
    }
    return "";
  }

  // Group categories under their parent: { Dress: [Pants, Tops], Footwear: [Shoes, Slippers] }
  const groups: Record<string, any[]> = {};
  const groupNames: string[] = [];
  for (let i = 0; i < props.categories.length; i++) {
    const category = props.categories[i];
    let groupName = "Other";
    if (category.parent_name !== null) {
      groupName = category.parent_name;
    }
    if (groups[groupName] === undefined) {
      groups[groupName] = [];
      groupNames.push(groupName);
    }
    groups[groupName].push(category);
  }

  const preview = gstPreview(price);

  let buttonText = "Save changes";
  if (isNew) {
    buttonText = "Create product";
  }
  if (saving) {
    buttonText = "Saving…";
  }

  return (
    <form className="panel admin-form" onSubmit={handleSubmit} noValidate>
      <div className="panel-title">Details</div>

      <div className="field">
        <label htmlFor="p-name">Name</label>
        <input id="p-name" className={inputClass("name")} value={name} maxLength={100}
          onChange={function (e) { setName(e.target.value); }} />
        {errors.name !== undefined && <div className="field-error">{errors.name}</div>}
      </div>

      <div className="field-row">
        <div className="field">
          <label htmlFor="p-category">Category</label>
          <select id="p-category" className={inputClass("categoryId")} value={categoryId}
            onChange={function (e) { setCategoryId(e.target.value); }}>
            <option value="">Choose…</option>
            {groupNames.map(function (groupName) {
              return (
                <optgroup key={groupName} label={groupName}>
                  {groups[groupName].map(function (category: any) {
                    return <option key={category.id} value={category.id}>{category.name}</option>;
                  })}
                </optgroup>
              );
            })}
          </select>
          {errors.categoryId !== undefined && <div className="field-error">{errors.categoryId}</div>}
        </div>
        <div className="field">
          <label htmlFor="p-price">Price (₹)</label>
          <input id="p-price" className={inputClass("price")} value={price} inputMode="decimal"
            onChange={function (e) { setPrice(e.target.value.replace(/[^0-9.]/g, "")); }} />
          {errors.price !== undefined && <div className="field-error">{errors.price}</div>}
          {preview !== null && (
            <div className="field-hint">
              Includes GST {preview.rate}% (₹{preview.gst}) · You receive ₹{preview.net}
            </div>
          )}
          {preview === null && <div className="field-hint">Price customers pay, GST included</div>}
        </div>
      </div>

      <div className="field">
        <div className="label-row">
          <label htmlFor="p-description">Description</label>
          <button type="button" className="button small ai-button" onClick={generateWithAi} disabled={aiWorking}>
            {aiWorking && "Writing…"}
            {aiWorking === false && "✨ Generate with AI"}
          </button>
        </div>
        <input
          className="ai-notes"
          placeholder="Optional details for AI: e.g. soft cotton, elastic waist, anti-slip sole"
          value={aiNotes}
          maxLength={300}
          onChange={function (e) { setAiNotes(e.target.value); }}
        />
        <textarea id="p-description" rows={8} value={description} maxLength={5000}
          onChange={function (e) { setDescription(e.target.value); }} />
        {aiError !== "" && <div className="field-error">{aiError}</div>}
        {previousDescription !== null && (
          <div className="field-hint">
            AI draft added. Check it, edit if needed, then click Save.{" "}
            <button type="button" className="link-button" onClick={undoAi}>Undo</button>
          </div>
        )}
      </div>

      {formError !== "" && <div className="form-error">{formError}</div>}
      {message !== "" && <div className="form-success">{message}</div>}

      <div className="form-actions">
        <button type="submit" className="button primary" disabled={saving}>{buttonText}</button>
      </div>
    </form>
  );
}
// ================= Visibility =================
function VisibilityPanel(props: { product: any; onChange: () => void }) {
    const [working, setWorking] = useState(false);
    const [error, setError] = useState("");

    async function toggle() {
        setError("");
        setWorking(true);
        try {
            await apiRequest("/admin/products/" + props.product.id, {
                method: "PATCH",
                body: { isActive: props.product.isActive === false }
            });
            props.onChange();
        } catch (err: any) {
            setError(err.message);
        } finally {
            setWorking(false);
        }
    }

    let text = "Hidden — customers can't see this product.";
    let buttonText = "Make active";
    if (props.product.isActive) {
        text = "Active — visible in the shop.";
        buttonText = "Hide from shop";
    }

    return (
        <div className="panel">
            <div className="panel-title">Visibility</div>
            <p className="muted">{text}</p>
            {error !== "" && <div className="form-error">{error}</div>}
            <button className="button" onClick={toggle} disabled={working}>
                {working && "Saving…"}
                {working === false && buttonText}
            </button>
        </div>
    );
}

// ================= One variant row =================
function VariantRow(props: { productId: number; variant: any; onChange: () => void }) {
    const variant = props.variant;
    const [stock, setStock] = useState(String(variant.stock));
    const [sku, setSku] = useState(variant.sku);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [working, setWorking] = useState(false);
    const [error, setError] = useState("");

    const changed = stock !== String(variant.stock) || sku !== variant.sku;

    async function save() {
        setError("");
        const stockNumber = Number(stock);
        if (stock === "" || Number.isInteger(stockNumber) === false || stockNumber < 0) {
            setError("Stock must be 0 or more");
            return;
        }
        setWorking(true);
        try {
            await apiRequest("/admin/products/" + props.productId + "/variants/" + variant.id, {
                method: "PATCH",
                body: { sku: sku.trim(), stock: stockNumber }
            });
            props.onChange();
        } catch (err: any) {
            setError(err.message);
        } finally {
            setWorking(false);
        }
    }

    async function remove() {
        setError("");
        setWorking(true);
        try {
            await apiRequest("/admin/products/" + props.productId + "/variants/" + variant.id, { method: "DELETE" });
            props.onChange();
        } catch (err: any) {
            setError(err.message);
            setConfirmDelete(false);
        } finally {
            setWorking(false);
        }
    }

    let stockClass = "small-input";
    if (Number(stock) === 0) {
        stockClass = "small-input zero-stock";
    }

    return (
        <tr>
            <td>{variant.color}</td>
            <td>{variant.size}</td>
            <td><input className="small-input sku-input" value={sku} onChange={function (e) { setSku(e.target.value.toUpperCase()); }} /></td>
            <td><input className={stockClass} value={stock} inputMode="numeric"
                onChange={function (e) { setStock(e.target.value.replace(/[^0-9]/g, "")); }} /></td>
            <td className="row-actions">
                {changed && <button className="button small primary" onClick={save} disabled={working}>Save</button>}
                {confirmDelete === false && (
                    <button className="link-button danger-text" onClick={function () { setConfirmDelete(true); }}>Delete</button>
                )}
                {confirmDelete && (
                    <span>
                        <button className="button small danger" onClick={remove} disabled={working}>Yes, delete</button>{" "}
                        <button className="button small" onClick={function () { setConfirmDelete(false); }}>No</button>
                    </span>
                )}
                {error !== "" && <div className="field-error">{error}</div>}
            </td>
        </tr>
    );
}

// ================= Variants =================
function VariantsSection(props: { product: any; onChange: () => void }) {
    const product = props.product;
    const [color, setColor] = useState("");
    const [size, setSize] = useState("");
    const [sku, setSku] = useState("");
    const [stock, setStock] = useState("");
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [formError, setFormError] = useState("");
    const [working, setWorking] = useState(false);

    // Existing colors → suggestions in the color box
    const colors: string[] = [];
    for (let i = 0; i < product.variants.length; i++) {
        if (colors.includes(product.variants[i].color) === false) {
            colors.push(product.variants[i].color);
        }
    }

    function autoSku() {
        if (color.trim() !== "" && size.trim() !== "") {
            setSku(makeSku(product.name, color, size));
        }
    }

    async function add(event: React.FormEvent) {
        event.preventDefault();
        setFormError("");

        let finalSku = sku.trim();
        if (finalSku === "" && color.trim() !== "" && size.trim() !== "") {
            finalSku = makeSku(product.name, color, size);   // fill it if left empty
        }

        const next: Record<string, string> = {};
        if (color.trim() === "") {
            next.color = "Enter a color";
        }
        if (size.trim() === "") {
            next.size = "Enter a size";
        }
        if (/^[A-Z0-9-]{3,50}$/.test(finalSku) === false) {
            next.sku = "3–50 letters, numbers or dashes";
        }
        const stockNumber = Number(stock);
        if (stock === "" || Number.isInteger(stockNumber) === false || stockNumber < 0) {
            next.stock = "0 or more";
        }
        setErrors(next);
        if (Object.keys(next).length > 0) {
            return;
        }

        setWorking(true);
        try {
            await apiRequest("/admin/products/" + product.id + "/variants", {
                method: "POST",
                body: { color: color.trim(), size: size.trim(), sku: finalSku, stock: stockNumber }
            });
            setSize("");
            setSku("");
            setStock("");          // keep the color → quick to add the next size
            props.onChange();
        } catch (err: any) {
            setFormError(err.message);
        } finally {
            setWorking(false);
        }
    }

    function inputClass(field: string) {
        if (errors[field] !== undefined) {
            return "invalid";
        }
        return "";
    }

    return (
        <div className="panel">
            <div className="panel-title">Variants ({product.variants.length})</div>

            {product.variants.length === 0 && <p className="muted">No variants yet. Add each color + size the customer can buy.</p>}

            {product.variants.length > 0 && (
                <table className="admin-table">
                    <thead>
                        <tr><th>Color</th><th>Size</th><th>SKU</th><th>Stock</th><th></th></tr>
                    </thead>
                    <tbody>
                        {product.variants.map(function (variant: any) {
                            // key includes stock+sku → the row resets after a save
                            return <VariantRow key={variant.id + "-" + variant.stock + "-" + variant.sku} productId={product.id} variant={variant} onChange={props.onChange} />;
                        })}
                    </tbody>
                </table>
            )}

            <form className="variant-add" onSubmit={add} noValidate>
                <div className="field">
                    <label>Color</label>
                    <input list="color-options" className={inputClass("color")} value={color}
                        onChange={function (e) { setColor(e.target.value); }} onBlur={autoSku} placeholder="Blue" />
                    <datalist id="color-options">
                        {colors.map(function (name) { return <option key={name} value={name} />; })}
                    </datalist>
                    {errors.color !== undefined && <div className="field-error">{errors.color}</div>}
                </div>
                <div className="field">
                    <label>Size</label>
                    <input list="size-options" className={inputClass("size")} value={size}
                        onChange={function (e) { setSize(e.target.value); }} onBlur={autoSku} placeholder="M or UK 8" />
                    <datalist id="size-options">
                        {SIZE_SUGGESTIONS.map(function (name) { return <option key={name} value={name} />; })}
                    </datalist>
                    {errors.size !== undefined && <div className="field-error">{errors.size}</div>}
                </div>
                <div className="field">
                    <label>SKU</label>
                    <input className={inputClass("sku")} value={sku}
                        onChange={function (e) { setSku(e.target.value.toUpperCase()); }} placeholder="Auto" />
                    {errors.sku !== undefined && <div className="field-error">{errors.sku}</div>}
                </div>
                <div className="field">
                    <label>Stock</label>
                    <input className={inputClass("stock")} value={stock} inputMode="numeric"
                        onChange={function (e) { setStock(e.target.value.replace(/[^0-9]/g, "")); }} placeholder="10" />
                    {errors.stock !== undefined && <div className="field-error">{errors.stock}</div>}
                </div>
                <button type="submit" className="button primary" disabled={working}>
                    {working && "Adding…"}
                    {working === false && "+ Add variant"}
                </button>
            </form>
            {formError !== "" && <div className="form-error">{formError}</div>}
        </div>
    );
}

// ================= Photos =================
function PhotosSection(props: { product: any; onChange: () => void }) {
    const product = props.product;
    const [uploadingColor, setUploadingColor] = useState("");
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [busyImageId, setBusyImageId] = useState<number | null>(null);
    const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});

    // One photo group per variant color
    const colors: string[] = [];
    for (let i = 0; i < product.variants.length; i++) {
        if (colors.includes(product.variants[i].color) === false) {
            colors.push(product.variants[i].color);
        }
    }

    function setColorError(color: string, message: string) {
        setErrors(function (old) {
            const next = Object.assign({}, old);
            next[color] = message;
            return next;
        });
    }

    async function upload(color: string, file: File) {
        setColorError(color, "");
        // Check in the browser first (the server checks again)
        if (IMAGE_TYPES.includes(file.type) === false) {
            setColorError(color, "Only JPG, PNG or WEBP images");
            return;
        }
        if (file.size > MAX_IMAGE_BYTES) {
            setColorError(color, "Image must be 2 MB or smaller");
            return;
        }

        const formData = new FormData();
        formData.append("color", color);
        formData.append("image", file);

        setUploadingColor(color);
        try {
            await apiUpload("/admin/products/" + product.id + "/images", formData);
            props.onChange();
        } catch (err: any) {
            setColorError(color, err.message);
        } finally {
            setUploadingColor("");
            const input = fileInputs.current[color];
            if (input !== null && input !== undefined) {
                input.value = "";        // allow choosing the same file again
            }
        }
    }

    async function imageAction(imageId: number, action: "first" | "delete") {
        setBusyImageId(imageId);
        try {
            if (action === "first") {
                await apiRequest("/admin/products/" + product.id + "/images/" + imageId + "/first", { method: "POST" });
            } else {
                await apiRequest("/admin/products/" + product.id + "/images/" + imageId, { method: "DELETE" });
            }
            props.onChange();
        } catch (err: any) {
            alertError(err.message);
        } finally {
            setBusyImageId(null);
        }
    }

    function alertError(message: string) {
        setColorError("_general", message);
    }

    if (colors.length === 0) {
        return (
            <div className="panel">
                <div className="panel-title">Photos</div>
                <p className="muted">Add a variant first. Photos are uploaded per color.</p>
            </div>
        );
    }

    return (
        <div className="panel">
            <div className="panel-title">Photos</div>
            <p className="muted small-text">Per color · JPG, PNG or WEBP · max 2 MB · portrait 800px works best. The first photo is the main one.</p>
            {errors._general !== undefined && errors._general !== "" && <div className="form-error">{errors._general}</div>}

            {colors.map(function (color) {
                const photos = [];
                for (let i = 0; i < product.images.length; i++) {
                    if (product.images[i].color.toLowerCase() === color.toLowerCase()) {
                        photos.push(product.images[i]);
                    }
                }

                return (
                    <div key={color} className="photo-group">
                        <div className="photo-group-head">
                            <strong>{color}</strong>
                            <span className="muted small-text">{photos.length} photos</span>
                        </div>

                        <div className="photo-grid">
                            {photos.map(function (photo: any, index: number) {
                                const busy = busyImageId === photo.id;
                                return (
                                    <div key={photo.id} className="photo-card">
                                        <img src={imageUrl(photo.path)} alt={color} />
                                        {index === 0 && <span className="photo-main">Main</span>}
                                        <div className="photo-actions">
                                            {index > 0 && (
                                                <button className="link-button" disabled={busy} onClick={function () { imageAction(photo.id, "first"); }}>Make main</button>
                                            )}
                                            <button className="link-button danger-text" disabled={busy} onClick={function () { imageAction(photo.id, "delete"); }}>Delete</button>
                                        </div>
                                    </div>
                                );
                            })}

                            <label className="photo-upload">
                                <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    ref={function (element) { fileInputs.current[color] = element; }}
                                    disabled={uploadingColor !== ""}
                                    onChange={function (e) {
                                        if (e.target.files !== null && e.target.files.length > 0) {
                                            upload(color, e.target.files[0]);
                                        }
                                    }}
                                />
                                {uploadingColor === color && <span>Uploading…</span>}
                                {uploadingColor !== color && <span>+ Add photo</span>}
                            </label>
                        </div>

                        {errors[color] !== undefined && errors[color] !== "" && <div className="field-error">{errors[color]}</div>}
                    </div>
                );
            })}
        </div>
    );
}

// ================= Page =================
export default function AdminProductEditPage() {
    const params = useParams();
    const isNew = params.id === "new";

    const [product, setProduct] = useState<any>(null);
    const [categories, setCategories] = useState<any[]>([]);
    const [error, setError] = useState("");

    async function load() {
        if (isNew) {
            return;
        }
        try {
            const data = await apiRequest("/admin/products/" + params.id);
            setProduct(data);
            setError("");
        } catch (err: any) {
            setError(err.message);
        }
    }

    useEffect(function () {
        apiRequest("/admin/categories")
            .then(function (result) {
                setCategories(result.categories);
            })
            .catch(function () {
                setCategories([]);
            });
    }, []);

    useEffect(function () {
        setProduct(null);
        load();
    }, [params.id]);

    if (error !== "") {
        return (
            <div className="admin-page">
                <Link to="/admin/products" className="back-link">← Products</Link>
                <div className="form-error">{error}</div>
            </div>
        );
    }

    if (isNew) {
        return (
            <div className="admin-page">
                <Link to="/admin/products" className="back-link">← Products</Link>
                <h1>Add product</h1>
                <p className="muted">Save the details first. Then you can add variants and photos.</p>
                <DetailsForm product={null} categories={categories} onSaved={load} />
            </div>
        );
    }

    if (product === null) {
        return <div className="panel"><div className="skeleton skeleton-line" /><div className="skeleton skeleton-line short" /></div>;
    }

    let badgeClass = "status-badge badge-hidden";
    let badgeText = "Hidden";
    if (product.isActive) {
        badgeClass = "status-badge badge-active";
        badgeText = "Active";
    }

    return (
        <div className="admin-page">
            <Link to="/admin/products" className="back-link">← Products</Link>
            <div className="page-head">
                <h1>{product.name}</h1>
                <span className={badgeClass}>{badgeText}</span>
            </div>

            <div className="admin-two-col">
                {/* key → form resets with fresh data after a save */}
                <DetailsForm key={product.id + "-" + product.updatedAt} product={product} categories={categories} onSaved={load} />
                <VisibilityPanel product={product} onChange={load} />
            </div>

            <VariantsSection product={product} onChange={load} />
            <PhotosSection product={product} onChange={load} />
        </div>
    );
}