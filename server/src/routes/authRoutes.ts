import express from "express";
import bcrypt from "bcryptjs";

import pool from "../db";
import requireAuth from "../middleware/auth";
import { checkLock, recordFailure, clearFailures } from "../services/loginLimiter";
import { readGuestToken, clearGuestToken } from "../lib/guestToken";
import { mergeGuestCart } from "../services/cartService";
import { getStoreConfig, getNumberSetting } from "../services/storeConfigService";
import { clearAuthCookies, REFRESH_COOKIE } from "../lib/authCookie";
import { issueTokens, rotateRefreshToken, revokeRefreshFamily } from "../services/tokenService";

const router = express.Router();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Same rule as the browser: 8+ characters with letters and numbers
function passwordProblem(password: string) {
  if (password.length < 8) {
    return "Password must be at least 8 characters";
  }
  if (/[A-Za-z]/.test(password) === false || /[0-9]/.test(password) === false) {
    return "Password must contain letters and numbers";
  }
  return "";
}

// Read a text field from the body safely ("" if missing)
function readText(value: unknown) {
  if (typeof value === "string") {
    return value;
  }
  return "";
}

// ---------- POST /auth/register ----------
router.post("/register", async function (req, res) {
  const name = readText(req.body.name).trim();
  const email = readText(req.body.email).trim().toLowerCase();
  const password = readText(req.body.password);
  let phone = null;
  if (req.body.phone !== undefined && req.body.phone !== "") {
    phone = String(req.body.phone);
  }

  if (name.length < 2 || email === "" || password === "") {
    res.status(400).json({ message: "Name, email and password are required" });
    return;
  }
  if (EMAIL_PATTERN.test(email) === false) {
    res.status(400).json({ message: "Enter a valid email" });
    return;
  }
  const problem = passwordProblem(password);
  if (problem !== "") {
    res.status(400).json({ message: problem });
    return;
  }

  try {
    const existing = await pool.query("SELECT id FROM users WHERE email = $1", [email]);
    if (existing.rows.length > 0) {
      res.status(409).json({ message: "Email already registered" });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      "INSERT INTO users (name, email, password_hash, phone) VALUES ($1, $2, $3, $4) RETURNING id, name, email, phone, created_at",
      [name, email, passwordHash, phone]
    );

    res.status(201).json({ message: "Registration successful", user: result.rows[0] });
  } catch (error: any) {
    if (error.code === "23505") {
      res.status(409).json({ message: "Email already registered" });
      return;
    }
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
});

// ---------- POST /auth/login ----------
router.post("/login", async function (req, res) {
  const email = readText(req.body.email).trim().toLowerCase();
  const password = readText(req.body.password);

  if (email === "" || password === "") {
    res.status(400).json({ message: "Email and password are required" });
    return;
  }

  const ip = req.ip as string;

  try {
    // 1. Locked? Check BEFORE the password
    const lock = await checkLock(email, ip);
    if (lock.locked === true) {
      const minutes = Math.ceil(lock.retryAfter / 60);
      res.setHeader("Retry-After", String(lock.retryAfter));
      res.status(429).json({ message: "Too many failed attempts. Try again in " + minutes + " minutes." });
      return;
    }

    const result = await pool.query(
      "SELECT id, name, email, role, password_hash FROM users WHERE email = $1",
      [email]
    );

    // 2. Email not found → failure
    if (result.rows.length === 0) {
      await recordFailure(email, ip, false);
      res.status(401).json({ message: "Invalid email or password" });
      return;
    }

    const user = result.rows[0];
    const isMatch = await bcrypt.compare(password, user.password_hash);

    // 3. Wrong password → failure
    if (isMatch === false) {
      await recordFailure(email, ip, true);
      res.status(401).json({ message: "Invalid email or password" });
      return;
    }

    // 4. Success → reset the counter
    await clearFailures(email);

    // 5. Merge guest cart (login must succeed even if this fails)
    let cartMessages: string[] = [];
    const guestToken = readGuestToken(req);
    if (guestToken !== null) {
      try {
        const config = await getStoreConfig();
        const maxQty = getNumberSetting(config, "cart_max_qty_per_item", 10);
        cartMessages = await mergeGuestCart(guestToken, user.id, maxQty);
        clearGuestToken(res);
      } catch (mergeError) {
        console.log("Cart merge failed:", mergeError);
      }
    }

    // 6. Access token (15 min) + refresh token (saved in DB) → both httpOnly cookies
    await issueTokens(res, user.id);

    // No token in the JSON
    res.json({
      message: "Login successful",
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      cartMessages: cartMessages
    });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
});

// ---------- POST /auth/refresh ----------
// Old refresh token in → new access + refresh token out
router.post("/refresh", async function (req, res) {
  const raw = req.cookies[REFRESH_COOKIE];
  if (typeof raw !== "string" || raw === "") {
    clearAuthCookies(res);
    res.status(401).json({ message: "Please log in again" });
    return;
  }

  try {
    const result = await rotateRefreshToken(res, raw);
    if (result === "ROTATED" || result === "RACE") {
      res.json({ ok: true });
      return;
    }
    if (result === "REUSED") {
      console.log("Refresh token reuse detected - all sessions of this user revoked");
    }
    // EXPIRED, INVALID or REUSED → logged out
    clearAuthCookies(res);
    res.status(401).json({ message: "Please log in again" });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
});

// ---------- GET /auth/me (protected) → who is logged in? ----------
router.get("/me", requireAuth, async function (req, res) {
  try {
    const result = await pool.query(
      "SELECT id, name, email, phone, role, created_at FROM users WHERE id = $1",
      [res.locals.userId]
    );
    if (result.rows.length === 0) {
      res.status(404).json({ message: "User not found" });
      return;
    }
    res.json({ user: result.rows[0] });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
});

// ---------- POST /auth/logout ----------
// Delete this login's tokens in DB + clear both cookies
router.post("/logout", async function (req, res) {
  const raw = req.cookies[REFRESH_COOKIE];
  if (typeof raw === "string" && raw !== "") {
    try {
      await revokeRefreshFamily(raw);
    } catch (error) {
      console.log("Logout revoke failed:", error);
    }
  }
  clearAuthCookies(res);
  res.json({ message: "Logged out" });
});

export default router;