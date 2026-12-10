import crypto from "crypto";
import jwt from "jsonwebtoken";
import type { Response } from "express";
import pool from "../db";
import {
    setAuthCookies,
    ACCESS_TOKEN_MINUTES,
    REFRESH_IDLE_DAYS,
    REFRESH_MAX_DAYS
} from "../lib/authCookie";

// Two tabs refreshing at the same moment is not theft
const REUSE_GRACE_SECONDS = 10;

function hashToken(raw: string) {
    return crypto.createHash("sha256").update(raw).digest("hex");
}

function daysFromNow(days: number) {
    return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

function makeAccessToken(userId: number) {
    return jwt.sign({ userId: userId }, process.env.JWT_SECRET as string, {
        expiresIn: ACCESS_TOKEN_MINUTES * 60
    });
}

// Create a random refresh token, save only its HASH in the DB, return the real one
async function saveRefreshToken(userId: number, familyId: string, familyExpiresAt: Date) {
    const raw = crypto.randomBytes(32).toString("hex");

    let expiresAt = daysFromNow(REFRESH_IDLE_DAYS);
    if (expiresAt.getTime() > familyExpiresAt.getTime()) {
        expiresAt = familyExpiresAt; // never go past the 30-day max
    }

    await pool.query(
        "INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at, family_expires_at) VALUES ($1, $2, $3, $4, $5)",
        [userId, hashToken(raw), familyId, expiresAt, familyExpiresAt]
    );
    return raw;
}

// LOGIN: new family + first pair (A1 + R1)
export async function issueTokens(res: Response, userId: number) {
    // Clean this user's old finished sessions
    await pool.query(
        "DELETE FROM refresh_tokens WHERE user_id = $1 AND family_expires_at < NOW()",
        [userId]
    );

    const familyId = crypto.randomUUID();
    const familyExpiresAt = daysFromNow(REFRESH_MAX_DAYS);
    const refreshToken = await saveRefreshToken(userId, familyId, familyExpiresAt);
    const accessToken = makeAccessToken(userId);
    setAuthCookies(res, accessToken, refreshToken);
}

// REFRESH: R1 → mark used → new A2 + R2
// Returns "ROTATED" | "RACE" | "EXPIRED" | "INVALID" | "REUSED"
export async function rotateRefreshToken(res: Response, raw: string) {
    const tokenHash = hashToken(raw);

    // 1. Mark used ONLY if not used and not expired (one atomic query → no double use)
    const updated = await pool.query(
        "UPDATE refresh_tokens SET used_at = NOW() WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW() RETURNING user_id, family_id, family_expires_at",
        [tokenHash]
    );

    if (updated.rows.length === 1) {
        const row = updated.rows[0];
        const newRefresh = await saveRefreshToken(row.user_id, row.family_id, new Date(row.family_expires_at));
        const newAccess = makeAccessToken(row.user_id);
        setAuthCookies(res, newAccess, newRefresh);
        return "ROTATED";
    }

    // 2. Not updated → find out why
    const found = await pool.query(
        "SELECT user_id, used_at FROM refresh_tokens WHERE token_hash = $1",
        [tokenHash]
    );
    if (found.rows.length === 0) {
        return "INVALID";
    }

    const row = found.rows[0];
    if (row.used_at === null) {
        return "EXPIRED";
    }

    const secondsAgo = (Date.now() - new Date(row.used_at).getTime()) / 1000;
    if (secondsAgo <= REUSE_GRACE_SECONDS) {
        return "RACE";
    }

    // 3. Used long ago and used again → stolen → kill ALL sessions of this user
    await pool.query("DELETE FROM refresh_tokens WHERE user_id = $1", [row.user_id]);
    return "REUSED";
}

// LOGOUT: delete this login's whole family
export async function revokeRefreshFamily(raw: string) {
    await pool.query(
        "DELETE FROM refresh_tokens WHERE family_id = (SELECT family_id FROM refresh_tokens WHERE token_hash = $1)",
        [hashToken(raw)]
    );
}