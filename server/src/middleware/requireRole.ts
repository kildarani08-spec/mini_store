import { Request, Response, NextFunction } from "express";
import pool from "../db";

// Checks the role in the DB (not the token), so a removed admin loses access immediately
export function requireRole(role: string) {
  return async function (req: Request, res: Response, next: NextFunction) {
    try {
      const result = await pool.query("SELECT role FROM users WHERE id = $1", [res.locals.userId]);

      if (result.rows.length === 0 || result.rows[0].role !== role) {
        res.status(403).json({ message: "Access denied" });
        return;
      }
      next();
    } catch (error) {
      console.log(error);
      res.status(500).json({ message: "Something went wrong" });
    }
  };
}