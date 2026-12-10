import { Link } from "react-router-dom";
import { formatPrice, imageUrl, deliveryBy } from "../lib/format";

export function ProductCard(props: { product: any; categoryName: string | undefined }) {
  const product = props.product;
  return (
    <Link to={"/products/" + product.id} className="product-card">
      <div className="product-image-wrap">
        <img src={imageUrl(product.image_url)} alt={product.name} loading="lazy" />
        {props.categoryName !== undefined && <span className="badge-pill">{props.categoryName}</span>}
      </div>
      <div className="product-card-body">
        <div className="product-name">{product.name}</div>
        <div className="delivery-line">{deliveryBy(5)}</div>
        <div className="product-card-footer">
          <span className="product-price">{formatPrice(product.price)}</span>
          <span className="view-link">View</span>
        </div>
      </div>
    </Link>
  );
}

// Grey shimmer card shown while products load
export function ProductCardSkeleton() {
  return (
    <div className="product-card">
      <div className="skeleton skeleton-image" />
      <div className="product-card-body">
        <div className="skeleton skeleton-line" />
        <div className="skeleton skeleton-line short" />
        <div className="skeleton skeleton-line short" />
      </div>
    </div>
  );
}