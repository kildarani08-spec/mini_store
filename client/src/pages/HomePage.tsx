import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../lib/api";
import { useCategories } from "../lib/useCategories";
import { ProductCard, ProductCardSkeleton } from "../components/ProductCard";
import HeroCarousel from "../components/HeroCarousel";

const TILE_COLORS = ["tile-rose", "tile-sand", "tile-sage", "tile-sky"];
const NEW_ARRIVALS_SLUG = "new-arrivals";
const ROW_SIZE = 4;

const TRUST_ITEMS = [
  { icon: "🚚", title: "Fast delivery", text: "Delivered in 3–5 days" },
  { icon: "🔒", title: "Secure payments", text: "UPI, cards & netbanking via Razorpay" },
  { icon: "📦", title: "Live order tracking", text: "Status updates in real time" },
  { icon: "⭐", title: "Real reviews", text: "From verified purchasers" }
];

export default function HomePage() {
  const categoryInfo = useCategories();
  const [newArrivals, setNewArrivals] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [tiles, setTiles] = useState<any[]>([]);

  // 1. "New arrivals" row = the New arrivals collection (admin picks + orders them)
  useEffect(function () {
    const controller = new AbortController();
    apiRequest("/collections/" + NEW_ARRIVALS_SLUG, { signal: controller.signal })
      .then(function (data) {
        const firstFour = [];
        for (let i = 0; i < data.products.length && i < ROW_SIZE; i++) {
          firstFour.push(data.products[i]);
        }
        setNewArrivals(firstFour);
      })
      .catch(function () {
        setNewArrivals([]);                 // collection is off / not found → row hides
      })
      .finally(function () {
        setLoading(false);
      });
    return function () {
      controller.abort();
    };
  }, []);

  // 2. Tiles = live collections in the shop menu (New arrivals has its own row)
  useEffect(function () {
    apiRequest("/collections/menu")
      .then(function (data) {
        const list = [];
        for (let i = 0; i < data.links.length; i++) {
          if (data.links[i].slug !== NEW_ARRIVALS_SLUG) {
            list.push(data.links[i]);
          }
        }
        setTiles(list);
      })
      .catch(function () {
        setTiles([]);
      });
  }, []);

  // 4 grey shimmer cards while products load
  const skeletons = [];
  for (let i = 0; i < ROW_SIZE; i++) {
    skeletons.push(<ProductCardSkeleton key={i} />);
  }

  return (
    <div>
      {/* Hero carousel (slides come from the DB) */}
      <HeroCarousel />

      {/* Trust strip */}
      <section className="trust-strip">
        {TRUST_ITEMS.map(function (item) {
          return (
            <div key={item.title} className="trust-item">
              <span className="trust-icon">{item.icon}</span>
              <div>
                <div className="trust-title">{item.title}</div>
                <div className="muted small-text">{item.text}</div>
              </div>
            </div>
          );
        })}
      </section>

      {/* Collection tiles */}
      {tiles.length > 0 && (
        <section className="home-section">
          <div className="section-head">
            <h2>Shop by category</h2>
          </div>
          <div className="tile-grid">
            {tiles.map(function (tile: any, index: number) {
              return (
                <Link key={tile.slug} to={"/collections/" + tile.slug} className={"category-tile " + TILE_COLORS[index % TILE_COLORS.length]}>
                  <span className="tile-name">{tile.title}</span>
                  <span className="tile-cta">Shop now →</span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* New arrivals (hidden when the collection is off or empty) */}
      {(loading || newArrivals.length > 0) && (
        <section className="home-section">
          <div className="section-head">
            <h2>New arrivals</h2>
            <Link to={"/collections/" + NEW_ARRIVALS_SLUG} className="see-all">See all →</Link>
          </div>
          <div className="product-grid">
            {loading && skeletons}
            {loading === false && newArrivals.map(function (product: any) {
              return (
                <ProductCard
                  key={product.id}
                  product={product}
                  categoryName={categoryInfo.names[product.category_id]}
                />
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}