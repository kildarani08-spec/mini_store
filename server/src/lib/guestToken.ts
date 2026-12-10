import crypto from "crypto";
import { Request, Response } from "express";

export const GUEST_COOKIE = "guest_cart_token";
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const TOKEN_FORMAT = /^[a-f0-9]{64}$/;

export function readGuestToken(req: Request) {
  if (!req.cookies) {
    return null;
  }
  const token = req.cookies[GUEST_COOKIE];
  if (typeof token !== "string" || TOKEN_FORMAT.test(token) === false) {
    return null;
  }
  return token;
}

export function createGuestToken(res: Response) {
  const token = crypto.randomBytes(32).toString("hex");   // 64 random characters
  res.cookie(GUEST_COOKIE, token, {
    httpOnly: true,                                        // JavaScript can't read it (safer)
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",         // HTTPS only in production
    maxAge: THIRTY_DAYS_MS                                 // survives closing the browser
  });
  return token;
}

export function clearGuestToken(res: Response) {
  res.clearCookie(GUEST_COOKIE);
}