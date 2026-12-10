import { describe, it, expect } from "vitest";
import { calculatePromotions, EngineLine, EnginePromo } from "./promoEngine";

// ---------- Helpers: build test data quickly ----------
function makeLine(lineId: number, categoryId: number, rupees: number, quantity: number): EngineLine {
  return {
    lineId: lineId,
    categoryId: categoryId,
    parentCategoryId: null,
    unitPaise: rupees * 100,
    quantity: quantity
  };
}

// A promo with sensible defaults; each test changes only what it needs
function makePromo(changes: Partial<EnginePromo>): EnginePromo {
  const promo: EnginePromo = {
    id: 1,
    name: "Test promo",
    code: null,
    triggerType: "AUTOMATIC",
    discountType: "PERCENT",
    discountValue: 10,
    maxDiscountPaise: null,
    bundleQuantity: null,
    bundlePricePaise: null,
    minOrderPaise: 0,
    combinable: true,
    priority: 100,
    firstOrderOnly: false,
    loggedInOnly: false,
    usageLimit: null,
    usedCount: 0,
    perCustomerLimit: null,
    customerUses: 0,
    includeCategoryIds: [],
    excludeCategoryIds: []
  };
  const keys = Object.keys(changes);
  for (let i = 0; i < keys.length; i++) {
    (promo as any)[keys[i]] = (changes as any)[keys[i]];
  }
  return promo;
}

const CONTEXT = { isLoggedIn: true, isFirstOrder: true, shippingFeePaise: 9900, enteredCode: null };

const TOPS = 5;
const SLIPPERS = 4;

// ---------- Tests ----------
describe("promo engine", function () {
  it("PERCENT discount respects the max cap", function () {
    const lines = [makeLine(1, TOPS, 3000, 1)];                              // ₹3000
    const promo = makePromo({ discountValue: 10, maxDiscountPaise: 20000 }); // 10%, cap ₹200
    const result = calculatePromotions(lines, [promo], CONTEXT);
    expect(result.itemDiscountPaise).toBe(20000);                            // ₹300 → capped at ₹200
  });

  it("FLAT discount is never more than the eligible amount", function () {
    const lines = [makeLine(1, TOPS, 50, 1)];                                // ₹50
    const promo = makePromo({ discountType: "FLAT", discountValue: 100 });   // ₹100 off
    const result = calculatePromotions(lines, [promo], CONTEXT);
    expect(result.itemDiscountPaise).toBe(5000);                             // only ₹50
  });

  it("MULTI_BUY: 2 for ₹500", function () {
    const lines = [makeLine(1, SLIPPERS, 299, 2)];                           // 2 × ₹299 = ₹598
    const promo = makePromo({
      discountType: "MULTI_BUY",
      discountValue: null,
      bundleQuantity: 2,
      bundlePricePaise: 50000,
      includeCategoryIds: [SLIPPERS]
    });
    const result = calculatePromotions(lines, [promo], CONTEXT);
    expect(result.itemDiscountPaise).toBe(9800);                             // saves ₹98
  });

  it("picks the best deal: one exclusive promo beats a weaker combinable stack", function () {
    const lines = [
      makeLine(1, TOPS, 699, 1),
      makeLine(2, TOPS, 599, 1),
      makeLine(3, SLIPPERS, 299, 2)
    ];
    const tops40 = makePromo({ id: 1, discountValue: 40, combinable: false, priority: 200, includeCategoryIds: [TOPS] });
    const slippers = makePromo({
      id: 2,
      discountType: "MULTI_BUY",
      discountValue: null,
      bundleQuantity: 2,
      bundlePricePaise: 50000,
      priority: 150,
      includeCategoryIds: [SLIPPERS]
    });
    const welcome = makePromo({ id: 3, code: "WELCOME10", triggerType: "CODE", discountValue: 10, maxDiscountPaise: 20000 });

    const result = calculatePromotions(lines, [tops40, slippers, welcome], {
      isLoggedIn: true,
      isFirstOrder: true,
      shippingFeePaise: 9900,
      enteredCode: "WELCOME10"
    });

    expect(result.itemDiscountPaise).toBe(51920);                            // Tops 40% = ₹519.20 wins
    expect(result.codeApplied).toBe(false);
    expect(result.codeMessage).toBe("This code can't be combined with a better offer already applied");
  });

  it("free shipping only when the minimum is met", function () {
    const promo = makePromo({ discountType: "FREE_SHIPPING", discountValue: null, minOrderPaise: 99900 });
    const small = calculatePromotions([makeLine(1, TOPS, 500, 1)], [promo], CONTEXT);   // ₹500
    const big = calculatePromotions([makeLine(1, TOPS, 1000, 1)], [promo], CONTEXT);    // ₹1000
    expect(small.shippingDiscountPaise).toBe(0);
    expect(big.shippingDiscountPaise).toBe(9900);
  });

  it("first-order-only promo is refused for a returning customer", function () {
    const promo = makePromo({ code: "WELCOME10", triggerType: "CODE", firstOrderOnly: true });
    const result = calculatePromotions([makeLine(1, TOPS, 1000, 1)], [promo], {
      isLoggedIn: true,
      isFirstOrder: false,
      shippingFeePaise: 0,
      enteredCode: "WELCOME10"
    });
    expect(result.itemDiscountPaise).toBe(0);
    expect(result.codeMessage).toBe("This offer is only for your first order");
  });

  // Regression test: protects a rule that must NEVER break
  it("total discount never exceeds the cart value", function () {
    const lines = [makeLine(1, TOPS, 100, 1)];                               // ₹100
    const a = makePromo({ id: 1, discountType: "FLAT", discountValue: 80 }); // ₹80 off
    const b = makePromo({ id: 2, discountType: "FLAT", discountValue: 80 }); // another ₹80 off
    const result = calculatePromotions(lines, [a, b], CONTEXT);
    expect(result.itemDiscountPaise).toBeLessThanOrEqual(10000);             // max ₹100
    expect(result.totalPaise).toBeGreaterThanOrEqual(0);                     // never negative
  });
});