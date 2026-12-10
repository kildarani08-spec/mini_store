import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { apiRequest } from "../lib/api";
import { resetSocket } from "../lib/socket";
import { useCart } from "./CartContext";

export type User = {
  id: number;
  name: string;
  email: string;
  phone?: string | null;
  role: string;
};

type AuthContextValue = {
  user: User | null;
  checking: boolean;          // true while we ask the server "who is logged in?"
  isLoggedIn: boolean;
  login: (email: string, password: string) => Promise<any>;
  register: (name: string, email: string, password: string, phone?: string) => Promise<any>;
  logout: () => Promise<void>;
  loadMe: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

// Server may send { user: {...} } or just {...}
function readUser(data: any) {
  if (data === null || data === undefined) {
    return null;
  }
  if (data.user !== undefined) {
    return data.user;
  }
  return data;
}

export function AuthProvider(props: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const cart = useCart();

  // 1. Ask the server who is logged in (cookie is sent automatically)
  async function loadMe() {
    try {
      const data = await apiRequest("/auth/me");
      setUser(readUser(data));
    } catch (error) {
      setUser(null); // 401 → nobody logged in
    }
  }

  // 2. On first page load
  useEffect(function () {
    async function start() {
      await loadMe();
      setChecking(false);
    }
    start();
  }, []);

  // 3. Login → server sets cookies → load user → reload cart → reconnect socket
  async function login(email: string, password: string) {
    const data = await apiRequest("/auth/login", {
      method: "POST",
      body: { email: email, password: password }
    });
    await loadMe();
    await cart.refreshCart();
    resetSocket();
    return data;
  }

  async function register(name: string, email: string, password: string, phone?: string) {
    await apiRequest("/auth/register", {
      method: "POST",
      body: { name: name, email: email, password: password, phone: phone }
    });
    return login(email, password);
  }

  async function logout() {
    try {
      await apiRequest("/auth/logout", { method: "POST" });
    } catch (error) {
      // even if the server fails, log out on this screen
    }
    setUser(null);
    resetSocket();
    await cart.refreshCart();
  }

  // 4. NEW: refresh token failed (api.ts sends "auth:expired") → show logged out
  useEffect(function () {
    function handleExpired() {
      setUser(null);
    }
    window.addEventListener("auth:expired", handleExpired);
    return function () {
      window.removeEventListener("auth:expired", handleExpired);
    };
  }, []);

  let isLoggedIn = false;
  if (user !== null) {
    isLoggedIn = true;
  }

  const value: AuthContextValue = {
    user: user,
    checking: checking,
    isLoggedIn: isLoggedIn,
    login: login,
    register: register,
    logout: logout,
    loadMe: loadMe
  };

  return <AuthContext.Provider value={value}>{props.children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === null) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return context;
}