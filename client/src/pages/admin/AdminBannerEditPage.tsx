import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { apiRequest, apiUpload } from "../../lib/api";
import { imageUrl } from "../../lib/format";
import { bannerStatus, toLocalInput, fromLocalInput } from "../../lib/promoDisplay";

const LINK_SUGGESTIONS = ["/shop", "/collections/new-arrivals", "/collections/tops", "/collections/pants",
  "/collections/shoes", "/collections/slippers", "/shop?sort=price_asc"];
const MAX_HERO_BYTES = 4 * 1024 * 1024;

function textOf(value: any) {
  if (value === null || value === undefined) {
    return "";
  }
  return String(value);
}

export default function AdminBannerEditPage() {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const isNew = params.id === "new";

  let startPlacement = "TOP_STRIP";
  if (searchParams.get("placement") === "HERO") {
    startPlacement = "HERO";
  }

  const [banner, setBanner] = useState<any>(null);
  const [promos, setPromos] = useState<any[]>([]);
  const [loadError, setLoadError] = useState("");

  const [placement, setPlacement] = useState(startPlacement);
  const [text, setText] = useState<Record<string, string>>({
    highlight: "", title: "", message: "", linkLabel: "", linkUrl: "", priority: "100", startsAt: "", endsAt: ""
  });
  const [promotionId, setPromotionId] = useState("");
  const [showCountdown, setShowCountdown] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [imageError, setImageError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  async function loadBanner() {
    const data = await apiRequest("/admin/banners/" + params.id);
    setBanner(data);
    setPlacement(data.placement);
    setText({
      highlight: textOf(data.highlight),
      title: textOf(data.title),
      message: textOf(data.message),
      linkLabel: textOf(data.link_label),
      linkUrl: textOf(data.link_url),
      priority: String(data.priority),
      startsAt: toLocalInput(data.starts_at),
      endsAt: toLocalInput(data.ends_at)
    });
    setPromotionId(textOf(data.promotion_id));
    setShowCountdown(data.show_countdown);
    setIsActive(data.is_active);
  }

  useEffect(function () {
    apiRequest("/admin/promos")
      .then(function (data) { setPromos(data.promos); })
      .catch(function () { setPromos([]); });

    if (isNew === false) {
      loadBanner().catch(function (err) { setLoadError(err.message); });
    }
  }, [params.id]);

  function setField(name: string, value: string) {
    setText(function (old) {
      const next = Object.assign({}, old);
      next[name] = value;
      return next;
    });
  }

  function validate() {
    const next: Record<string, string> = {};
    if (text.message.trim() === "") {
      next.message = "Enter the message";
    }
    if (placement === "HERO" && text.title.trim() === "") {
      next.title = "Hero slides need a title";
    }
    const hasLabel = text.linkLabel.trim() !== "";
    const hasUrl = text.linkUrl.trim() !== "";
    if (hasLabel !== hasUrl) {
      next.linkUrl = "Give both a link text and a link, or neither";
    }
    if (hasUrl && text.linkUrl.trim().startsWith("/") === false) {
      next.linkUrl = "Link must start with / (a page on this site)";
    }
    const priority = Number(text.priority);
    if (text.priority === "" || Number.isInteger(priority) === false || priority < 0 || priority > 1000) {
      next.priority = "Whole number from 0 to 1000";
    }
    if (showCountdown && text.endsAt === "") {
      next.endsAt = "A countdown needs an end date";
    }
    if (text.startsAt !== "" && text.endsAt !== "" && new Date(text.endsAt) <= new Date(text.startsAt)) {
      next.endsAt = "End must be after start";
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function buildBody() {
    let promo: number | null = null;
    if (promotionId !== "") {
      promo = Number(promotionId);
    }
    return {
      placement: placement,
      highlight: text.highlight.trim(),
      title: text.title.trim(),
      message: text.message.trim(),
      linkLabel: text.linkLabel.trim(),
      linkUrl: text.linkUrl.trim(),
      showCountdown: showCountdown,
      promotionId: promo,
      priority: Number(text.priority),
      startsAt: fromLocalInput(text.startsAt),
      endsAt: fromLocalInput(text.endsAt),
      isActive: isActive
    };
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setFormError("");
    setMessage("");
    if (validate() === false) {
      return;
    }
    setSaving(true);
    try {
      if (isNew) {
        const result = await apiRequest("/admin/banners", { method: "POST", body: buildBody() });
        if (placement === "HERO") {
          navigate("/admin/content/banners/" + result.id);    // next: upload the image
        } else {
          navigate("/admin/content");
        }
      } else {
        await apiRequest("/admin/banners/" + params.id, { method: "PATCH", body: buildBody() });
        await loadBanner();
        setMessage("Saved");
      }
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function removeBanner() {
    try {
      await apiRequest("/admin/banners/" + params.id, { method: "DELETE" });
      navigate("/admin/content");
    } catch (err: any) {
      setFormError(err.message);
    }
  }

  async function uploadImage(file: File) {
    setImageError("");
    if (["image/jpeg", "image/png", "image/webp"].includes(file.type) === false) {
      setImageError("Only JPG, PNG or WEBP images");
      return;
    }
    if (file.size > MAX_HERO_BYTES) {
      setImageError("Image must be 4 MB or smaller");
      return;
    }
    const formData = new FormData();
    formData.append("image", file);
    setUploading(true);
    try {
      await apiUpload("/admin/banners/" + params.id + "/image", formData);
      await loadBanner();
    } catch (err: any) {
      setImageError(err.message);
    } finally {
      setUploading(false);
      if (fileInput.current !== null) {
        fileInput.current.value = "";
      }
    }
  }

  function inputClass(field: string) {
    if (errors[field] !== undefined) {
      return "invalid";
    }
    return "";
  }

  function textField(field: string, label: string, placeholder: string, hint: string, maxLength: number) {
    return (
      <div className="field">
        <label htmlFor={"b-" + field}>{label}</label>
        <input id={"b-" + field} className={inputClass(field)} value={text[field]} placeholder={placeholder} maxLength={maxLength}
          list={field === "linkUrl" ? "link-options" : undefined}
          onChange={function (e) { setField(field, e.target.value); }} />
        {hint !== "" && <div className="field-hint">{hint}</div>}
        {errors[field] !== undefined && <div className="field-error">{errors[field]}</div>}
      </div>
    );
  }

  if (loadError !== "") {
    return (
      <div className="admin-page">
        <Link to="/admin/content" className="back-link">← Content</Link>
        <div className="form-error">{loadError}</div>
      </div>
    );
  }
  if (isNew === false && banner === null) {
    return <div className="panel"><div className="skeleton skeleton-line" /></div>;
  }

  let title = "New top strip message";
  if (placement === "HERO") {
    title = "New hero slide";
  }
  if (isNew === false) {
    title = "Edit banner";
  }

  return (
    <div className="admin-page">
      <Link to="/admin/content" className="back-link">← Content</Link>
      <div className="page-head">
        <h1>{title}</h1>
        {banner !== null && <span className={"status-badge " + bannerStatus(banner).className}>{bannerStatus(banner).label}</span>}
      </div>

      {/* Live preview */}
      <div className="panel">
        <div className="panel-title">Preview</div>
        {placement === "TOP_STRIP" && (
          <div className="announcement">
            {text.highlight !== "" && <em className="announcement-highlight">{text.highlight}</em>}
            {text.message === "" && <span className="muted">Your message…</span>}
            {text.message}
            {text.linkLabel !== "" && <span className="announcement-link">{text.linkLabel}</span>}
          </div>
        )}
        {placement === "HERO" && (
          <div className="hero-preview">
            {banner !== null && banner.image_path !== null && <img src={imageUrl(banner.image_path)} alt="" />}
            <div className="hero-preview-text">
              {text.highlight !== "" && <span className="hero-preview-tag">{text.highlight}</span>}
              <strong>{text.title === "" && "Title…"}{text.title}</strong>
              <span>{text.message}</span>
              {text.linkLabel !== "" && <span className="button small primary">{text.linkLabel}</span>}
            </div>
          </div>
        )}
      </div>

      <form className="panel admin-form" onSubmit={handleSubmit} noValidate>
        {isNew && (
          <div className="field">
            <label htmlFor="b-placement">Where</label>
            <select id="b-placement" value={placement} onChange={function (e) { setPlacement(e.target.value); }}>
              <option value="TOP_STRIP">Top strip (above the header)</option>
              <option value="HERO">Home page hero slide</option>
            </select>
          </div>
        )}

        <div className="field-row">
          {textField("highlight", "Small tag (optional)", "Doorbuster / LIMITED TIME", "", 40)}
          {placement === "HERO" && textField("title", "Title", "Tops at 40% off", "", 100)}
        </div>
        {textField("message", "Message", "Free shipping on orders above ₹999", "", 200)}

        <div className="field-row">
          {textField("linkLabel", "Button / link text (optional)", "SHOP NOW", "", 30)}
          {textField("linkUrl", "Link (optional)", "/collections/tops", "Pages on this site only", 200)}
        </div>
        <datalist id="link-options">
          {LINK_SUGGESTIONS.map(function (link) { return <option key={link} value={link} />; })}
        </datalist>

        <div className="field-row">
          <div className="field">
            <label htmlFor="b-promo">Linked promo (optional)</label>
            <select id="b-promo" value={promotionId} onChange={function (e) { setPromotionId(e.target.value); }}>
              <option value="">None (always shows while on)</option>
              {promos.map(function (promo: any) {
                return <option key={promo.id} value={promo.id}>{promo.name}</option>;
              })}
            </select>
            <div className="field-hint">If linked, the banner hides when that promo is off, scheduled or used up.</div>
          </div>
          {textField("priority", "Priority (0–1000)", "100", "Higher shows first", 4)}
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor="b-start">Starts (optional)</label>
            <input id="b-start" type="datetime-local" value={text.startsAt} onChange={function (e) { setField("startsAt", e.target.value); }} />
            <div className="field-hint">Empty = now</div>
          </div>
          <div className="field">
            <label htmlFor="b-end">Ends (optional)</label>
            <input id="b-end" type="datetime-local" className={inputClass("endsAt")} value={text.endsAt}
              onChange={function (e) { setField("endsAt", e.target.value); }} />
            <div className="field-hint">Empty = no end</div>
            {errors.endsAt !== undefined && <div className="field-error">{errors.endsAt}</div>}
          </div>
        </div>

        <label className="checkbox-row">
          <input type="checkbox" checked={showCountdown} onChange={function (e) { setShowCountdown(e.target.checked); }} />
          Show "Ends in 05:12:30" countdown (needs an end date)
        </label>
        <label className="checkbox-row">
          <input type="checkbox" checked={isActive} onChange={function (e) { setIsActive(e.target.checked); }} />
          Banner is turned on
        </label>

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
              <button type="button" className="button danger" onClick={removeBanner}>Yes, delete</button>
              <button type="button" className="button" onClick={function () { setConfirmDelete(false); }}>No</button>
            </>
          )}
        </div>
      </form>

      {/* Hero image (after the slide exists) */}
      {isNew === false && placement === "HERO" && (
        <div className="panel">
          <div className="panel-title">Slide image</div>
          <p className="muted small-text">Landscape, about 1600 × 700 px, JPG/WEBP under 4 MB (compress with squoosh.app).</p>
          {banner.image_path !== null && <img src={imageUrl(banner.image_path)} alt="" className="banner-image-large" />}
          <label className="button">
            <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={uploading}
              onChange={function (e) {
                if (e.target.files !== null && e.target.files.length > 0) {
                  uploadImage(e.target.files[0]);
                }
              }} />
            {uploading && "Uploading…"}
            {uploading === false && banner.image_path === null && "Upload image"}
            {uploading === false && banner.image_path !== null && "Replace image"}
          </label>
          {imageError !== "" && <div className="field-error">{imageError}</div>}
        </div>
      )}
    </div>
  );
}