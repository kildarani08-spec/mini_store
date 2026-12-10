import { z } from "zod";

export const updateSettingsSchema = z.object({
  shippingFee: z.number().int().min(0).max(1000),
  promosEnabled: z.boolean(),
  cartMaxQtyPerItem: z.number().int().min(1).max(50),
  productPageSize: z.number().int().min(1).max(48),
  defaultDeliveryDays: z.string().regex(/^\d{1,2}-\d{1,2}$/, "Use the format 5-7")
}).partial().superRefine(function (data, ctx) {
  if (data.defaultDeliveryDays !== undefined) {
    const parts = data.defaultDeliveryDays.split("-");
    if (Number(parts[0]) < 1 || Number(parts[0]) > Number(parts[1])) {
      ctx.addIssue({ code: "custom", path: ["defaultDeliveryDays"], message: "Min days must be 1+ and not more than max" });
    }
  }
});