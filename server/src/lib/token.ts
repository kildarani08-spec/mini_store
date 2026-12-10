import jwt from "jsonwebtoken";

// Reads "Bearer xxx" and verifies it. Returns what happened.
export function checkBearerToken(authHeader: string | undefined) {
  if (!authHeader) {
    return { status: "none", userId: null, message: "No token provided" };
  }

  const parts = authHeader.split(" ");
  if (parts.length !== 2 || parts[0] !== "Bearer") {
    return { status: "invalid", userId: null, message: "Invalid token format" };
  }

  try {
    const payload: any = jwt.verify(parts[1], process.env.JWT_SECRET as string);
    return { status: "ok", userId: payload.userId, message: "" };
  } catch (error: any) {
    if (error.name === "TokenExpiredError") {
      return { status: "invalid", userId: null, message: "Token expired" };
    }
    return { status: "invalid", userId: null, message: "Invalid token" };
  }
}