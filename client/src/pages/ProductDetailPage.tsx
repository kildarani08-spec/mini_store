import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiRequest, graphqlRequest } from "../lib/api";
import { formatPrice, imageUrl, deliveryRange } from "../lib/format";
import { useCart } from "../context/CartContext";
import DeliveryCheck from "../components/DeliveryCheck";

const PRODUCT_QUERY = `
  query ProductPage($id: ID!) {
    product(id: $id) {
      id
      name
      price
      description
      imageUrl
      category { name }
      variants { id size color inStock lowStock }
      images { color path }
      details { section items }
      reviewSummary {
        average
        count
        stars { one two three four five }
        fit { verdict percent }
      }
      reviews(sort: HELPFUL, limit: 3) {
        total
        reviews { id name rating title comment verifiedPurchase }
      }
    }
  }
`;

const FIT_LABELS: Record<string, string> = { SMALL: "Runs small", TRUE: "True to size", LARGE: "Runs large" };
const SECTION_LABELS: Record<string, string> = { FIT: "Fit", FABRIC: "Fabric", CARE: "Care" };
const MAX_QTY = 10;

// Approximate conversion (adult). Real stores show a chart like this per brand.
const SHOE_SIZE_CHART = [
  { uk: "UK 6", us: "US 7", eu: "EU 40", cm: "24.5 cm" },
  { uk: "UK 7", us: "US 8", eu: "EU 41", cm: "25.4 cm" },
  { uk: "UK 8", us: "US 9", eu: "EU 42", cm: "26.2 cm" },
  { uk: "UK 9", us: "US 10", eu: "EU 43", cm: "27.1 cm" },
  { uk: "UK 10", us: "US 11", eu: "EU 44", cm: "27.9 cm" }
];

function stars(rating: number) {
  let text = "";
  for (let i = 1; i <= 5; i++) {
    if (i <= Math.round(rating)) {
      text = text + "★";
    } else {
      text = text + "☆";
    }
  }
  return text;
}

// If a color has exactly one size in stock, return it (auto-select), otherwise ""
function onlySizeFor(variants: any[], color: string) {
  const sizes: string[] = [];
  for (let i = 0; i < variants.length; i++) {
    if (variants[i].color === color && variants[i].inStock === true) {
      sizes.push(variants[i].size);
    }
  }
  if (sizes.length === 1) {
    return sizes[0];
  }
  return "";
}

// First photo for a color (or null)
function imageForColor(images: any[], color: string) {
  for (let i = 0; i < images.length; i++) {
    if (images[i].color === color) {
      return images[i].path;
    }
  }
  return null;
}

export default function ProductDetailPage() {
  const params = useParams();
  const cartInfo = useCart();

  const [product, setProduct] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [color, setColor] = useState("");
  const [size, setSize] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState("");
  const [showSizeGuide, setShowSizeGuide] = useState(false);

  useEffect(function () {
    const controller = new AbortController();
    setLoading(true);
    setError("");

    graphqlRequest(PRODUCT_QUERY, { id: params.id }, controller.signal)
      .then(function (data) {
        if (data.product === null) {
          setError("Product not found");
          return;
        }
        setProduct(data.product);
        if (data.product.variants.length > 0) {
          const firstColor = data.product.variants[0].color;
          setColor(firstColor);
          setSize(onlySizeFor(data.product.variants, firstColor));
        }
      })
      .catch(function (err) {
        if (err.name !== "AbortError") {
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
  }, [params.id]);

  if (loading) {
    return (
      <div className="pdp">
        <div className="panel"><div className="skeleton skeleton-image" /></div>
        <div className="panel">
          <div className="skeleton skeleton-line" />
          <div className="skeleton skeleton-line short" />
          <div className="skeleton skeleton-line short" />
        </div>
      </div>
    );
  }
  if (error !== "") {
    return (
      <div className="empty-state">
        <div className="empty-icon">😕</div>
        <h3>{error}</h3>
        <Link to="/shop" className="button primary">Back to shop</Link>
      </div>
    );
  }
  if (product === null) {
    return <p className="muted">Loading…</p>;
  }

  // Unique colors (in DB order)
  const colors: string[] = [];
  for (let i = 0; i < product.variants.length; i++) {
    if (colors.indexOf(product.variants[i].color) === -1) {
      colors.push(product.variants[i].color);
    }
  }

  // Sizes for the chosen color
  const sizeOptions: any[] = [];
  for (let i = 0; i < product.variants.length; i++) {
    if (product.variants[i].color === color) {
      sizeOptions.push(product.variants[i]);
    }
  }

  // The exact variant = color + size
  let selected = null;
  for (let i = 0; i < sizeOptions.length; i++) {
    if (sizeOptions[i].size === size) {
      selected = sizeOptions[i];
    }
  }

  // Main photo = the chosen color's photo (fallback: the product photo)
  let mainImage = imageForColor(product.images, color);
  if (mainImage === null) {
    mainImage = product.imageUrl;
  }

  // Footwear = sizes like "UK 7" → show the size guide link
  let isFootwear = false;
  if (product.variants.length > 0 && String(product.variants[0].size).startsWith("UK")) {
    isFootwear = true;
  }

  function chooseColor(newColor: string) {
    setColor(newColor);
    setSize(onlySizeFor(product.variants, newColor));
    setMessage("");
  }

  async function addToCart() {
    if (selected === null) {
      setMessage("Please choose a size");
      return;
    }
    setAdding(true);
    setMessage("");
    try {
      await apiRequest("/cart/items", {
        method: "POST",
        body: { variantId: Number(selected.id), quantity: quantity }   // GraphQL IDs are strings
      });
      await cartInfo.refreshCart();
      setMessage("Added to cart ✓");
    } catch (err: any) {
      setMessage(err.message);
    } finally {
      setAdding(false);
    }
  }

  function changeQuantity(step: number) {
    let next = quantity + step;
    if (next < 1) {
      next = 1;
    }
    if (next > MAX_QTY) {
      next = MAX_QTY;
    }
    setQuantity(next);
  }

  let buttonLabel = "Add to cart";
  if (adding) {
    buttonLabel = "Adding…";
  } else if (selected !== null && selected.inStock === false) {
    buttonLabel = "Sold out";
  }

  // Star breakdown rows: 5★ … 1★
  const summary = product.reviewSummary;
  let reviewCount = 0;
  if (summary !== null) {
    reviewCount = Number(summary.count);        // "0" (text from Postgres) → 0
  }
  const starRows = [];
  if (reviewCount > 0) {
    const counts = [summary.stars.five, summary.stars.four, summary.stars.three, summary.stars.two, summary.stars.one];
    for (let i = 0; i < 5; i++) {
      const count = Number(counts[i]);
      starRows.push({ label: (5 - i) + "★", count: count, percent: Math.round((count / reviewCount) * 100) });
    }
  }

  let sizeGuideLabel = "Size guide";
  if (showSizeGuide) {
    sizeGuideLabel = "Hide size guide";
  }

  return (
    <div>
      <div className="breadcrumb">
        <Link to="/">Home</Link> / <Link to="/shop">Shop</Link> / {product.name}
      </div>

      <div className="pdp">
        <div className="panel pdp-image-panel">
          <img className="pdp-image" src={imageUrl(mainImage)} alt={product.name + " in " + color} />
        </div>

        <div className="panel">
          <div className="pdp-category">{product.category.name}</div>
          <h1 className="pdp-title">{product.name}</h1>

          {reviewCount > 0 && (
            <div className="rating-line">
              {stars(summary.average)} {summary.average} · {summary.count} reviews
              {summary.fit !== null && (
                <span className="fit-chip">{FIT_LABELS[summary.fit.verdict]} ({summary.fit.percent}%)</span>
              )}
            </div>
          )}

          <div className="pdp-price">{formatPrice(product.price)}</div>
          <div className="tax-note">Inclusive of all taxes</div>
          <div className="muted small-text">Inclusive of all taxes</div>

          {/* Color: photo swatches */}
          <div className="option-label">Color: {color}</div>
          {colors.length > 1 && (
            <div className="swatch-list">
              {colors.map(function (c) {
                let className = "swatch";
                if (c === color) {
                  className = "swatch active";
                }
                const swatchImage = imageForColor(product.images, c);
                return (
                  <button key={c} className={className} onClick={function () { chooseColor(c); }}
                    aria-label={"Color " + c}>
                    {swatchImage !== null && <img src={imageUrl(swatchImage)} alt={c} />}
                    <span>{c}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Size */}
          <div className="option-label size-label-row">
            <span>
              Size
              {message === "Please choose a size" && <span className="size-error"> · Please choose a size</span>}
            </span>
            {isFootwear && (
              <button className="link-button" onClick={function () { setShowSizeGuide(!showSizeGuide); }}>
                {sizeGuideLabel}
              </button>
            )}
          </div>

          {isFootwear && showSizeGuide && (
            <table className="size-table">
              <thead>
                <tr><th>UK</th><th>US</th><th>EU</th><th>Foot length</th></tr>
              </thead>
              <tbody>
                {SHOE_SIZE_CHART.map(function (row) {
                  return (
                    <tr key={row.uk}><td>{row.uk}</td><td>{row.us}</td><td>{row.eu}</td><td>{row.cm}</td></tr>
                  );
                })}
              </tbody>
            </table>
          )}

          <div className="chip-list">
            {sizeOptions.map(function (v) {
              let className = "chip size-chip";
              if (v.size === size) {
                className = "chip size-chip active";
              }
              if (v.inStock === false) {
                className = className + " disabled";
              }
              return (
                <button key={v.id} className={className} disabled={v.inStock === false}
                  onClick={function () { setSize(v.size); setMessage(""); }}>
                  {v.size}
                </button>
              );
            })}
          </div>

          {selected !== null && selected.lowStock === true && <p className="warning">Only a few left!</p>}

          <div className="buy-row">
            <div className="qty">
              <button onClick={function () { changeQuantity(-1); }}>−</button>
              <span>{quantity}</span>
              <button onClick={function () { changeQuantity(1); }}>+</button>
            </div>
            <button className="button primary wide" onClick={addToCart}
              disabled={adding || (selected !== null && selected.inStock === false)}>
              {buttonLabel}
            </button>
          </div>
          {message !== "" && message !== "Please choose a size" && <p className="muted">{message}</p>}

          <DeliveryCheck />
          <div className="trust-row">
            <span>🔒 Secure checkout with Razorpay</span>
            <span>🚚 Delivered to your door</span>
          </div>

          {product.description !== null && <p className="pdp-description">{product.description}</p>}
        </div>
      </div>

      <div className="pdp-sections">
        <div className="panel">
          <h3 style={{ marginBottom: 14 }}>Specifications</h3>
          {product.details.length === 0 && <p className="muted">No details yet.</p>}
          <div className="detail-grid">
            {product.details.map(function (section: any) {
              let label = SECTION_LABELS[section.section];
              if (label === undefined) {
                label = section.section;
              }
              return (
                <div key={section.section} className="detail-card">
                  <h4>{label}</h4>
                  <ul>
                    {section.items.map(function (item: string, index: number) {
                      return <li key={index}>{item}</li>;
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>

        <div className="panel">
          <h3 style={{ marginBottom: 14 }}>Customer reviews</h3>
          {summary === null && <p className="muted">Reviews are unavailable right now.</p>}
          {summary !== null && reviewCount === 0 && <p className="muted">No reviews yet. Be the first to review!</p>}
          {starRows.length > 0 && (
            <div className="review-summary">
              <div>
                <div className="big-rating">{summary.average}</div>
                <div className="muted">{summary.count} reviews</div>
              </div>
              <div className="star-bars">
                {starRows.map(function (row) {
                  return (
                    <div key={row.label} className="star-bar">
                      <span>{row.label}</span>
                      <div className="bar"><span style={{ width: row.percent + "%" }} /></div>
                      <span>{row.count}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {product.reviews !== null && product.reviews.reviews.map(function (review: any) {
            return (
              <div key={review.id} className="review">
                <div>{stars(review.rating)} <strong>{review.title}</strong></div>
                <div className="muted">
                  {review.name}
                  {review.verifiedPurchase && <span className="verified">Verified Purchaser</span>}
                </div>
                <p>{review.comment}</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}