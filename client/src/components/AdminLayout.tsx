import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function AdminLayout() {
  const auth = useAuth();
  const navigate = useNavigate();

  let name = "";
  if (auth.user !== null) {
    name = auth.user.name;
  }

  async function handleLogout() {
    await auth.logout();
    navigate("/login");
  }

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <Link to="/admin" className="admin-logo">MINI STORE<span>Admin</span></Link>
        <nav className="admin-nav">
          <NavLink to="/admin" end>Dashboard</NavLink>
          <NavLink to="/admin/orders">Orders</NavLink>
          <NavLink to="/admin/products">Products</NavLink>
          <NavLink to="/admin/customers">Customers</NavLink>
          <NavLink to="/admin/discounts">Discounts</NavLink>
          <NavLink to="/admin/content">Content</NavLink>
          <NavLink to="/admin/reviews">Reviews</NavLink>
          <NavLink to="/admin/settings">Settings</NavLink>
        </nav>
        <Link to="/" className="admin-shop-link">← View shop</Link>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <span className="muted">Signed in as <strong>{name}</strong></span>
          <button type="button" className="button small" onClick={handleLogout}>Log out</button>
        </header>
        <main className="admin-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}