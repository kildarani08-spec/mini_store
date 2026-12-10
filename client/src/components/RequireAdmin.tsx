import type { ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const ADMIN_ROLES = ["super_admin"];

export default function RequireAdmin(props: { children: ReactNode }) {
  const auth = useAuth();
  const location = useLocation();

  // 1. Still asking /auth/me → wait (don't redirect too early)
  if (auth.checking) {
    return <div className="admin-loading">Loading…</div>;
  }

  // 2. Not logged in → login page, then come back here
  if (auth.user === null) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={"/login?next=" + next} replace />;
  }

  // 3. Logged in but a normal customer → not allowed
  if (ADMIN_ROLES.includes(auth.user.role) === false) {
    return (
      <div className="empty-state">
        <div className="empty-icon">🔒</div>
        <h3>Admins only</h3>
        <p className="muted">Your account doesn't have access to this area.</p>
        <Link to="/" className="button primary">Go to the shop</Link>
      </div>
    );
  }

  // 4. Admin → show the page
  return <>{props.children}</>;
}