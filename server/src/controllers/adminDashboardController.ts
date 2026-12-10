import type { Request, Response } from "express";
import * as adminDashboardService from "../services/adminDashboardService";

// GET /admin/dashboard
export async function getDashboard(req: Request, res: Response) {
  try {
    const data = await adminDashboardService.getDashboard();
    res.json(data);
  } catch (error) {
    console.log("Dashboard failed:", error);
    res.status(500).json({ message: "Couldn't load the dashboard" });
  }
}