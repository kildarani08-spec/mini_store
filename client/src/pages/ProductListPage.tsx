import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { apiRequest } from "../lib/api";
import { useCategories } from "../lib/useCategories";
import { ProductCard, ProductCardSkeleton } from "../components/ProductCard";

const SORT_OPTIONS = [
  { key: "default", label: "Featured" },
  { key: "newest", label: "Newest" },
  { key: "price_asc", label: "Price: Low to High" },
  { key: "price_desc", label: "Price: High to Low" }
];

const PRICE_CHIPS = [
  { label: "Any price", min: "", max: "" },
  { label: "Under ₹500", min: "", max: "500" },
  { label: "₹500 – ₹1,000", min: "500", max: "1000" },
  { label: "₹1,000 – ₹2,000", min: "1000", max: "2000" },
  { label: "Above ₹2,000", min: "2000", max: "" }
];

// All filters in the URL (color, size, price, sort…) go to the API as they are
function buildUrl(searchParams: URLSearchParams, cursor: string | null) {
  const params = new URLSearchParams(searchParams);
  if (params.get("sort") === null) {
    params.set("sort", "default");
  }
  if (cursor !== null) {
    params.set("cursor", cursor);
  }
  return "/products?" + params.toString();
}

function readParam(params: URLSearchParams, name: string, fallback: string) {
  const value = params.get(name);
  if (value === null) {
    return fallback;
  }
  return value;
}

// "black,white" → ["black", "white"]
function readList(text: string | null) {
  const result: string[] = [];
  if (text === null) {
    return result;
  }
  const parts = text.split(",");
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] !== "") {
      result.push(parts[i]);
    }
  }
  return result;
}

export default function ProductListPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const sort = readParam(searchParams, "sort", "default");
  const minPrice = readParam(searchParams, "minPrice", "");
  const maxPrice = readParam(searchParams, "maxPrice", "");
  const queryText = searchParams.toString();

  const categoryInfo = useCategories();
  const [products, setProducts] = useState<any[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [minInput, setMinInput] = useState(minPrice);
  const [maxInput, setMaxInput] = useState(maxPrice);
  const [facets, setFacets] = useState<any[]>([]);

  const loadingRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(function () {
    setMinInput(minPrice);
    setMaxInput(maxPrice);
  }, [minPrice, maxPrice]);

  // Filter options (Color, Size, Fabric, Gender) once
  useEffect(function () {
    apiRequest("/facets")
      .then(function (data) { setFacets(data.facets); })
      .catch(function () { setFacets([]); });
  }, []);

  // First page: every time any filter in the URL changes
  useEffect(function () {
    const controller = new AbortController();
    setLoading(true);
    loadingRef.current = true;
    setError("");
    setProducts([]);                                   // show skeletons, not old results

    apiRequest(buildUrl(searchParams, null), { signal: controller.signal })
      .then(function (data) {
        setProducts(data.products);
        setNextCursor(data.nextCursor);
        setHasMore(data.hasMore);
      })
      .catch(function (err) {
        if (err.name === "AbortError") {
          return;
        }
        setError(err.message);
      })
      .finally(function () {
        if (controller.signal.aborted === false) {
          setLoading(false);
          loadingRef.current = false;
        }
      });

    return function () {
      controller.abort();
    };
  }, [queryText]);

  async function loadMore() {
    if (loadingRef.current === true || hasMore === false || nextCursor === null) {
      return;
    }
    loadingRef.current = true;
    setLoading(true);
    try {
      const data = await apiRequest(buildUrl(searchParams, nextCursor));
      setProducts(function (old) {
        return old.concat(data.products);
      });
      setNextCursor(data.nextCursor);
      setHasMore(data.hasMore);
    } catch (err: any) {
      setError(err.message);
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }

  const loadMoreRef = useRef(loadMore);
  loadMoreRef.current = loadMore;

  // Infinite scroll: load more when the bottom comes into view
  useEffect(function () {
    const element = sentinelRef.current;
    if (element === null) {
      return;
    }
    const observer = new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting === true) {
        loadMoreRef.current();
      }
    }, { rootMargin: "300px" });
    observer.observe(element);
    return function () {
      observer.disconnect();
    };
  }, [products.length, hasMore]);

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

  // Tick / untick one option (OR inside a group)
  function toggleOption(key: string, value: string) {
    const current = readList(searchParams.get(key));
    const updated: string[] = [];
    let found = false;
    for (let i = 0; i < current.length; i++) {
      if (current[i] === value) {
        found = true;
      } else {
        updated.push(current[i]);
      }
    }
    if (found === false) {
      updated.push(value);
    }
    const changes: Record<string, string> = {};
    changes[key] = updated.join(",");
    updateParams(changes);
  }

  function clearFilters() {
    setSearchParams(new URLSearchParams());
  }

  // Chips for active checkbox filters: "Black ✕"
  const chips: any[] = [];
  for (let f = 0; f < facets.length; f++) {
    const selected = readList(searchParams.get(facets[f].key));
    for (let s = 0; s < selected.length; s++) {
      let label = selected[s];
      for (let o = 0; o < facets[f].options.length; o++) {
        if (facets[f].options[o].value === selected[s]) {
          label = facets[f].options[o].label;
        }
      }
      chips.push({ key: facets[f].key, value: selected[s], label: label });
    }
  }

  let countText = products.length + " products";
  if (products.length === 1) {
    countText = "1 product";
  }
  if (hasMore === true) {
    countText = products.length + "+ products";
  }

  const skeletons = [];
  for (let i = 0; i < 4; i++) {
    skeletons.push(<ProductCardSkeleton key={"s" + i} />);
  }

  return (
    <div>
      <div className="breadcrumb"><Link to="/">Home</Link> / Shop</div>
      <div className="page-header">
        <div>
          <h1 className="page-title">All products</h1>
          <div className="muted">Showing {countText}</div>
        </div>
        <select className="input" value={sort}
          onChange={function (e) { updateParams({ sort: e.target.value }); }}>
          {SORT_OPTIONS.map(function (option) {
            return <option key={option.key} value={option.key}>{option.label}</option>;
          })}
        </select>
      </div>

      <div className="shop-layout">
        <aside className="sidebar">
          <div className="panel">
            {/* Color, Size, Fabric, Gender */}
            {facets.map(function (facet: any) {
              const selected = readList(searchParams.get(facet.key));
              return (
                <div key={facet.key} className="filter-group">
                  <div className="filter-group-title">{facet.label}</div>
                  {facet.options.map(function (option: any) {
                    return (
                      <label key={option.value} className="filter-option">
                        <input
                          type="checkbox"
                          checked={selected.indexOf(option.value) !== -1}
                          onChange={function () { toggleOption(facet.key, option.value); }}
                        />
                        <span>{option.label}</span>
                        <span className="muted small-text">({option.count})</span>
                      </label>
                    );
                  })}
                </div>
              );
            })}

            {/* Price */}
            <div className="filter-group">
              <div className="filter-group-title">Price range</div>
              <div className="chip-list">
                {PRICE_CHIPS.map(function (chip) {
                  let className = "chip";
                  if (chip.min === minPrice && chip.max === maxPrice) {
                    className = "chip active";
                  }
                  return (
                    <button key={chip.label} className={className}
                      onClick={function () { updateParams({ minPrice: chip.min, maxPrice: chip.max }); }}>
                      {chip.label}
                    </button>
                  );
                })}
              </div>
              <form className="price-inputs"
                onSubmit={function (e) { e.preventDefault(); updateParams({ minPrice: minInput, maxPrice: maxInput }); }}>
                <input className="input small" placeholder="Min ₹" value={minInput} inputMode="numeric"
                  onChange={function (e) { setMinInput(e.target.value.replace(/[^0-9]/g, "")); }} />
                <input className="input small" placeholder="Max ₹" value={maxInput} inputMode="numeric"
                  onChange={function (e) { setMaxInput(e.target.value.replace(/[^0-9]/g, "")); }} />
                <button type="submit" className="button small"
                  disabled={minInput === minPrice && maxInput === maxPrice}>
                  Go
                </button>
              </form>
            </div>
          </div>
        </aside>

        <section>
          {chips.length > 0 && (
            <div className="chip-row">
              {chips.map(function (chip: any) {
                return (
                  <button key={chip.key + chip.value} type="button" className="filter-chip"
                    onClick={function () { toggleOption(chip.key, chip.value); }}>
                    {chip.label} ✕
                  </button>
                );
              })}
              <button type="button" className="link-button" onClick={clearFilters}>Clear all</button>
            </div>
          )}

          {error !== "" && <p className="error">{error}</p>}

          <div className="product-grid">
            {products.map(function (product) {
              return <ProductCard key={product.id} product={product} categoryName={categoryInfo.names[product.category_id]} />;
            })}
            {loading && skeletons}
          </div>

          {loading === false && products.length === 0 && error === "" && (
            <div className="empty-state">
              <div className="empty-icon">🔍</div>
              <h3>No products match these filters</h3>
              <p className="muted">Try removing a filter.</p>
              <button className="button primary" onClick={clearFilters}>Clear filters</button>
            </div>
          )}
          {hasMore === false && products.length > 0 && (
            <p className="muted list-status">You've seen all products.</p>
          )}
          <div ref={sentinelRef} style={{ height: 1 }} />
        </section>
      </div>
    </div>
  );
}