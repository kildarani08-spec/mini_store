import { Navigate, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "../context/AuthContext";

export default function RequireLogin(props: { children: ReactNode }) {
  const auth = useAuth();
  const location = useLocation();

  if (auth.checking) {
    return <p className="muted">Loading…</p>;
  }
  if (auth.user === null) {
    // Come back here after logging in
    return <Navigate to={"/login?next=" + encodeURIComponent(location.pathname)} replace />;
  }
  return <>{props.children}</>;
}