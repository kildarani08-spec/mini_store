import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { apiRequest } from "../lib/api";
import { formatPrice } from "../lib/format";
import { useCategories } from "../lib/useCategories";
import { ProductCard, ProductCardSkeleton } from "../components/ProductCard";

const SORTS = [
  { value: "", label: "Featured" },
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" }
];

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

export default function CollectionPage() {
  const params = useParams();
  const categoryInfo = useCategories();
  const [searchParams, setSearchParams] = useSearchParams();

  const [collection, setCollection] = useState<any>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [facets, setFacets] = useState<any[]>([]);
  const [priceRange, setPriceRange] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [minText, setMinText] = useState("");
  const [maxText, setMaxText] = useState("");

  const queryText = searchParams.toString();

  // 1. Filter options: once per collection
  useEffect(function () {
    setFacets([]);
    setPriceRange(null);
    apiRequest("/collections/" + params.slug + "/facets")
      .then(function (data) {
        setFacets(data.facets);
        setPriceRange(data.price);
      })
      .catch(function () {
        setFacets([]);                         // no filters is fine, products still show
      });
  }, [params.slug]);

  // 2. Products: every time the collection or the filters in the URL change
  useEffect(function () {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    let url = "/collections/" + params.slug;
    if (queryText !== "") {
      url = url + "?" + queryText;
    }
    apiRequest(url, { signal: controller.signal })
      .then(function (data) {
        setCollection(data.collection);
        setProducts(data.products);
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
  }, [params.slug, queryText]);

  // Price boxes follow the URL
  useEffect(function () {
    let min = searchParams.get("minPrice");
    if (min === null) {
      min = "";
    }
    let max = searchParams.get("maxPrice");
    if (max === null) {
      max = "";
    }
    setMinText(min);
    setMaxText(max);
  }, [queryText]);

  function setParam(name: string, value: string) {
    const next = new URLSearchParams(searchParams);
    if (value === "") {
      next.delete(name);
    } else {
      next.set(name, value);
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
    setParam(key, updated.join(","));
  }

  function applyPrice(event: React.FormEvent) {
    event.preventDefault();
    const next = new URLSearchParams(searchParams);
    if (minText === "") {
      next.delete("minPrice");
    } else {
      next.set("minPrice", minText);
    }
    if (maxText === "") {
      next.delete("maxPrice");
    } else {
      next.set("maxPrice", maxText);
    }
    setSearchParams(next);
  }

  function clearAll() {
    setSearchParams(new URLSearchParams());
  }

  // Chips for the active filters: "Black ✕"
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
  let priceChip = "";
  if (searchParams.get("minPrice") !== null || searchParams.get("maxPrice") !== null) {
    let from = "₹0";
    if (searchParams.get("minPrice") !== null) {
      from = formatPrice(Number(searchParams.get("minPrice")));
    }
    let to = "any";
    if (searchParams.get("maxPrice") !== null) {
      to = formatPrice(Number(searchParams.get("maxPrice")));
    }
    priceChip = from + " – " + to;
  }
  const hasFilters = chips.length > 0 || priceChip !== "";

  let sortValue = "";
  if (searchParams.get("sort") !== null) {
    sortValue = String(searchParams.get("sort"));
  }

  if (error !== "") {
    return (
      <div className="empty-state">
        <div className="empty-icon">🔍</div>
        <h3>{error}</h3>
        <Link to="/shop" className="button primary">Browse all products</Link>
      </div>
    );
  }

  const skeletons = [];
  for (let i = 0; i < 4; i++) {
    skeletons.push(<ProductCardSkeleton key={i} />);
  }

  let title = "…";
  if (collection !== null) {
    title = collection.title;
  }

  return (
    <div>
      <div className="breadcrumb">
        <Link to="/">Home</Link> / {title}
      </div>

      {collection !== null && (
        <div className="collection-header">
          <h1 className="page-title">{collection.title}</h1>
          {collection.description !== null && <p className="muted">{collection.description}</p>}
        </div>
      )}

      <div className="collection-layout">
        {/* Filters */}
        <aside className="filter-panel">
          <div className="filter-panel-head">
            <strong>Filters</strong>
            {hasFilters && <button type="button" className="link-button" onClick={clearAll}>Clear all</button>}
          </div>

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

          {priceRange !== null && (
            <form className="filter-group" onSubmit={applyPrice}>
              <div className="filter-group-title">Price</div>
              <div className="muted small-text">{formatPrice(priceRange.min)} – {formatPrice(priceRange.max)}</div>
              <div className="price-inputs">
                <input inputMode="numeric" placeholder="Min" value={minText}
                  onChange={function (e) { setMinText(e.target.value.replace(/[^0-9]/g, "")); }} />
                <span>–</span>
                <input inputMode="numeric" placeholder="Max" value={maxText}
                  onChange={function (e) { setMaxText(e.target.value.replace(/[^0-9]/g, "")); }} />
                <button type="submit" className="button small">Go</button>
              </div>
            </form>
          )}
        </aside>

        {/* Products */}
        <div>
          <div className="collection-toolbar">
            <span className="muted small-text">
              {products.length} {products.length === 1 && "product"}{products.length !== 1 && "products"}
            </span>
            <select value={sortValue} onChange={function (e) { setParam("sort", e.target.value); }} aria-label="Sort products">
              {SORTS.map(function (sort) {
                return <option key={sort.value} value={sort.value}>{sort.label}</option>;
              })}
            </select>
          </div>

          {hasFilters && (
            <div className="chip-row">
              {chips.map(function (chip: any) {
                return (
                  <button key={chip.key + chip.value} type="button" className="filter-chip"
                    onClick={function () { toggleOption(chip.key, chip.value); }}>
                    {chip.label} ✕
                  </button>
                );
              })}
              {priceChip !== "" && (
                <button type="button" className="filter-chip"
                  onClick={function () {
                    const next = new URLSearchParams(searchParams);
                    next.delete("minPrice");
                    next.delete("maxPrice");
                    setSearchParams(next);
                  }}>
                  {priceChip} ✕
                </button>
              )}
            </div>
          )}

          <div className="product-grid">
            {loading && skeletons}
            {loading === false && products.map(function (product) {
              return (
                <ProductCard
                  key={product.id}
                  product={product}
                  categoryName={categoryInfo.names[product.category_id]}
                />
              );
            })}
          </div>

          {loading === false && products.length === 0 && (
            <div className="empty-state">
              <div className="empty-icon">🛍️</div>
              <h3>No products match these filters</h3>
              {hasFilters && <button type="button" className="button primary" onClick={clearAll}>Clear filters</button>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}