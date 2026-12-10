import { Link } from "react-router-dom";

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <div>
          <h4>MINI STORE</h4>
          <p>Everyday fashion for the whole family. Secure payments by Razorpay.</p>
        </div>
        <div>
          <h4>Help</h4>
          <Link to="/track">Track your order</Link>
          <Link to="/orders">My orders</Link>
          <Link to="/login">Login / Register</Link>
        </div>
        <div>
          <h4>Shop</h4>
          <Link to="/shop">All products</Link>
          <Link to="/shop?sort=newest">New arrivals</Link>
          <Link to="/shop?sort=price_asc">Best prices</Link>
        </div>
      </div>
      <div className="footer-bottom">© {new Date().getFullYear()} Mini Store. Practice project.</div>
    </footer>
  );
}