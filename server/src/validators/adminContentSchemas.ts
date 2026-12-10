import { z } from "zod";

// Internal links only: "/collections/tops", "/shop?sort=price_asc"
const INTERNAL_LINK = /^\/[a-zA-Z0-9\-_/?=&.]*$/;

export const bannerIdSchema = z.coerce.number().int().positive();

const bannerFields = {
  placement: z.enum(["TOP_STRIP", "HERO"]),
  highlight: z.string().trim().max(40).nullable(),
  title: z.string().trim().max(100).nullable(),
  message: z.string().trim().min(1).max(200),
  linkLabel: z.string().trim().max(30).nullable(),
  linkUrl: z.string().trim().regex(INTERNAL_LINK, "Link must start with / (inside this site)").max(200).nullable(),
  showCountdown: z.boolean(),
  promotionId: z.number().int().positive().nullable(),
  priority: z.number().int().min(0).max(1000),
  startsAt: z.string().datetime().nullable(),
  endsAt: z.string().datetime().nullable(),
  isActive: z.boolean(),
  showInMenu: z.boolean(),
  menuPosition: z.number().int().min(0).max(99)
};

export const createBannerSchema = z.object(bannerFields).superRefine(function (data, ctx) {
  if (data.placement === "HERO" && (data.title === null || data.title === "")) {
    ctx.addIssue({ code: "custom", path: ["title"], message: "Hero slides need a title" });
  }
  const hasLabel = data.linkLabel !== null && data.linkLabel !== "";
  const hasUrl = data.linkUrl !== null && data.linkUrl !== "";
  if (hasLabel !== hasUrl) {
    ctx.addIssue({ code: "custom", path: ["linkUrl"], message: "Give both a link text and a link, or neither" });
  }
  if (data.showCountdown === true && data.endsAt === null) {
    ctx.addIssue({ code: "custom", path: ["endsAt"], message: "A countdown needs an end date" });
  }
  if (data.startsAt !== null && data.endsAt !== null && new Date(data.endsAt) <= new Date(data.startsAt)) {
    ctx.addIssue({ code: "custom", path: ["endsAt"], message: "End must be after start" });
  }
});

// Edit: same fields, all optional (the form sends everything anyway)
export const updateBannerSchema = z.object(bannerFields).partial().refine(function (data) {
  return Object.keys(data).length > 0;
}, { message: "Send at least one field" });
// ================= Collections =================
const SLUG = /^[a-z0-9-]{1,60}$/;

export const collectionIdSchema = z.coerce.number().int().positive();

const collectionFields = {
  title: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).nullable(),
  ruleType: z.enum(["MANUAL", "CATEGORY", "NEWEST"]),
  categoryId: z.number().int().positive().nullable(),
  newestLimit: z.number().int().min(1).max(48).nullable(),
  isActive: z.boolean(),
  showInMenu: z.boolean(),
  menuPosition: z.number().int().min(0).max(99)
};

function checkRule(data: any, ctx: z.RefinementCtx) {
  if (data.ruleType === "CATEGORY" && (data.categoryId === null || data.categoryId === undefined)) {
    ctx.addIssue({ code: "custom", path: ["categoryId"], message: "Choose a category" });
  }
  if (data.ruleType === "NEWEST" && (data.newestLimit === null || data.newestLimit === undefined)) {
    ctx.addIssue({ code: "custom", path: ["newestLimit"], message: "How many newest products?" });
  }
}

export const createCollectionSchema = z.object({
  slug: z.string().regex(SLUG, "Slug: lowercase letters, numbers and dashes"),
  ...collectionFields
}).superRefine(checkRule);

// Slug is NOT here → it can't be changed after creating
export const updateCollectionSchema = z.object(collectionFields).partial().superRefine(function (data, ctx) {
  if (data.ruleType !== undefined) {
    checkRule(data, ctx);
  }
});

export const collectionProductSchema = z.object({
  productId: z.number().int().positive()
});

export const collectionOrderSchema = z.object({
  productIds: z.array(z.number().int().positive()).max(200)
});