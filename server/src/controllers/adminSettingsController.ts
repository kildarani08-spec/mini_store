import { Request, Response } from "express";
import * as adminSettingsService from "../services/adminSettingsService";
import { updateSettingsSchema } from "../validators/adminSettingsSchemas";

export async function getSettings(req: Request, res: Response) {
  try {
    res.json(await adminSettingsService.getSettings());
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
}

export async function updateSettings(req: Request, res: Response) {
  const body = updateSettingsSchema.safeParse(req.body);
  if (body.success === false) {
    const issue = body.error.issues[0];
    res.status(400).json({ message: issue.path.join(".") + ": " + issue.message });
    return;
  }
  try {
    res.json(await adminSettingsService.updateSettings(body.data));
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
}