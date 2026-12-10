import { Request, Response, NextFunction } from "express";
import { checkBearerToken } from "../lib/token";

// Login OPTIONAL (guest allowed)
export function optionalAuth(req: Request, res: Response, next: NextFunction) {
  const result = checkBearerToken(req.headers.authorization);

  if (result.status === "none") {
    next();                       // no token → guest
    return;
  }
  if (result.status === "invalid") {
    res.status(401).json({ message: result.message });
    return;
  }

  res.locals.userId = result.userId;
  next();
}