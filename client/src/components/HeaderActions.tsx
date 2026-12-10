import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";

// ---------- Icons (simple line icons) ----------
function PersonIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
    </svg>
  );
}

function BagIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 8h14l-1 13H6L5 8z" />
      <path d="M9 8V6a3 3 0 0 1 6 0v2" />
    </svg>
  );
}

function BoxIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 7l9-4 9 4-9 4-9-4z" />
      <path d="M3 7v10l9 4 9-4V7" />
      <path d="M12 11v10" />
    </svg>
  );
}

// ---------- Account dropdown (logged in) ----------
function AccountMenu() {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close the menu when the page changes
  useEffect(function () {
    setOpen(false);
  }, [location.pathname]);

  // Close on click outside or Esc key
  useEffect(function () {
    if (open === false) {
      return;
    }
    function handleClick(event: MouseEvent) {
      if (menuRef.current !== null && menuRef.current.contains(event.target as Node) === false) {
        setOpen(false);
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return function () {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  if (auth.user === null) {
    return null;
  }

  // "Akira Tanaka" → "Akira"
  const firstName = auth.user.name.split(" ")[0];

  function toggle() {
    if (open) {
      setOpen(false);
    } else {
      setOpen(true);
    }
  }

  async function handleLogout() {
    setOpen(false);
    await auth.logout();
    navigate("/");
  }

  return (
    <div className="account-menu" ref={menuRef}>
      <button type="button" className="header-icon-link" aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
        <PersonIcon />
        <span>Hi, {firstName} ▾</span>
      </button>

      {open && (
        <div className="account-dropdown" role="menu">
          <div className="account-dropdown-head">
            <strong>{auth.user.name}</strong>
            <span className="muted small-text">{auth.user.email}</span>
          </div>
          <Link to="/orders" role="menuitem">My orders</Link>
          <Link to="/account/addresses" role="menuitem">Saved addresses</Link>
          <Link to="/track" role="menuitem">Track an order</Link>
          {auth.user.role === "super_admin" && <Link to="/admin" role="menuitem">Admin dashboard</Link>}
          <div className="account-divider" />
          <button type="button" role="menuitem" className="account-logout" onClick={handleLogout}>Log out</button>
        </div>
      )}
    </div>
  );
}

// ---------- All header icons ----------
export default function HeaderActions() {
  const auth = useAuth();
  const cartInfo = useCart();
  const count = cartInfo.itemCount;

  let cartLabel = "Bag, empty";
  if (count > 0) {
    cartLabel = "Bag, " + count + " items";
  }

  return (
    <div className="header-actions">
      {/* Guests track with order number + email; logged-in users find it in the menu */}
      {auth.user === null && (
        <Link to="/track" className="header-icon-link">
          <BoxIcon />
          <span>Track</span>
        </Link>
      )}

      {/* While checking login, keep the space (no flash of "Sign in") */}
      {auth.checking && <div className="header-icon-placeholder" />}

      {auth.checking === false && auth.user === null && (
        <Link to="/login" className="header-icon-link">
          <PersonIcon />
          <span>Sign in</span>
        </Link>
      )}

      {auth.checking === false && auth.user !== null && <AccountMenu />}

      <Link to="/cart" className="header-icon-link cart-link" aria-label={cartLabel}>
        <BagIcon />
        <span>Bag</span>
        {count > 0 && <span className="cart-badge">{count}</span>}
      </Link>
    </div>
  );
}