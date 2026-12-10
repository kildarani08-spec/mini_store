import { Request, Response, NextFunction } from "express";
import { checkBearerToken } from "../lib/token";

// Login REQUIRED
function requireAuth(req: Request, res: Response, next: NextFunction) {
  const result = checkBearerToken(req.headers.authorization);

  if (result.status !== "ok") {
    res.status(401).json({ message: result.message });
    return;
  }

  res.locals.userId = result.userId;
  next();
}

export default requireAuth;