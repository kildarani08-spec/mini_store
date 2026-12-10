import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

export const AUTH_COOKIE = "auth_token";
export const REFRESH_COOKIE = "refresh_token";

export const ACCESS_TOKEN_MINUTES = 15;
export const REFRESH_IDLE_DAYS = 7;
export const REFRESH_MAX_DAYS = 30;

// Refresh cookie is sent ONLY to /auth/... (refresh + logout need it)
const REFRESH_PATH =refreshCookiePath()
const DAY_MS = 24 * 60 * 60 * 1000;
// Browser path for the refresh cookie: "/auth" locally, "/api/auth" on the live site
function refreshCookiePath() {
  if (process.env.REFRESH_COOKIE_PATH !== undefined) {
    return process.env.REFRESH_COOKIE_PATH;
  }
  return "/auth";
}
function isProduction() {
  return process.env.NODE_ENV === "production";
}

export function setAuthCookies(res: Response, accessToken: string, refreshToken: string) {
  // Access cookie lives as long as the session, but the JWT INSIDE dies in 15 min.
  // So the browser still sends the old JWT → server says "expired" → frontend refreshes.
  res.cookie(AUTH_COOKIE, accessToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction(),
    path: "/",
    maxAge: REFRESH_MAX_DAYS * DAY_MS
  });
  res.cookie(REFRESH_COOKIE, refreshToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction(),
    path: REFRESH_PATH,
    maxAge: REFRESH_MAX_DAYS * DAY_MS
  });
}

export function clearAuthCookies(res: Response) {
  res.clearCookie(AUTH_COOKIE, { httpOnly: true, sameSite: "lax", secure: isProduction(), path: "/" });
  res.clearCookie(REFRESH_COOKIE, { httpOnly: true, sameSite: "lax", secure: isProduction(), path: REFRESH_PATH });
}

// Cookie → Authorization header. If the access token is expired → 401 TOKEN_EXPIRED
export function cookieToBearer(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies[AUTH_COOKIE];

  if (req.headers.authorization !== undefined) {
    next();
    return;
  }
  if (typeof token !== "string" || token === "") {
    next();
    return;
  }

  try {
    jwt.verify(token, process.env.JWT_SECRET as string);
    req.headers.authorization = "Bearer " + token;
    next();
  } catch (error) {
    // These continue as guest: /auth (login, refresh, logout, me), /graphql (public product data), /health
    if (req.path.startsWith("/auth") || req.path.startsWith("/graphql") || req.path === "/health") {
      next();
      return;
    }
    res.status(401).json({ message: "Session expired", code: "TOKEN_EXPIRED" });
  }
}