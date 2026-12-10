import { Request, Response, NextFunction } from "express";
import pool from "../db";

const STAFF_ROLES = ["super_admin"];

// Staff accounts can't buy: keeps orders/revenue clean and admin sessions out of checkout
export async function blockStaffOrders(req: Request, res: Response, next: NextFunction) {
  const userId = res.locals.userId;
  if (userId === undefined || userId === null) {
    next();                                    // guest → allowed
    return;
  }
  try {
    const result = await pool.query("SELECT role FROM users WHERE id = $1", [userId]);
    if (result.rows.length > 0 && STAFF_ROLES.indexOf(result.rows[0].role) !== -1) {
      res.status(403).json({ message: "Admin accounts can't place orders. Please use a customer account." });
      return;
    }
    next();
  } catch (error) {
    next(error);
  }
}