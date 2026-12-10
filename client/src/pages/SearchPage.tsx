import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { apiRequest } from "../lib/api";
import { formatPrice, imageUrl } from "../lib/format";

export default function SearchPage() {
  const [searchParams] = useSearchParams();
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exact, setExact] = useState(true);

  let query = "";
  if (searchParams.get("q") !== null) {
    query = String(searchParams.get("q"));
  }

  useEffect(function () {
    if (query.trim().length < 2) {
      setProducts([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    apiRequest("/search?q=" + encodeURIComponent(query))
      .then(function (data) { setProducts(data.products); setExact(data.exact); })
      .catch(function (err) { setError(err.message); })
      .finally(function () { setLoading(false); });
  }, [query]);

  return (
    <div className="home-section">
      <div className="section-head">
        <h2>Results for “{query}”</h2>
      </div>

      {loading && <p className="muted">Searching…</p>}
      {error !== "" && <div className="form-error">{error}</div>}

      {loading === false && error === "" && products.length === 0 && (
        <div className="empty-state">
          <h3>No matching products</h3>
          <p className="muted">Try different words, or browse all products.</p>
          <Link to="/shop" className="button primary">All products</Link>
        </div>
      )}
      {loading === false && exact === false && products.length > 0 && (
        <p className="muted">No exact matches. Here are the closest items.</p>
      )}
      <div className="product-grid">
        {products.map(function (product: any) {
          return (
            <Link key={product.id} to={"/products/" + product.id} className="search-card">
              {product.thumbnail !== null && <img src={imageUrl(product.thumbnail)} alt={product.name} />}
              <div className="search-card-body">
                <div className="muted small-text">{product.category_name}</div>
                <div className="search-card-name">{product.name}</div>
                <div className="search-card-price">{formatPrice(product.price)}</div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}