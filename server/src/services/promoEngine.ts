import { toRupees } from "../lib/money";

export type EngineLine = {
  lineId: number;
  categoryId: number;
  parentCategoryId: number | null;
  unitPaise: number;
  quantity: number;
};

export type EnginePromo = {
  id: number;
  name: string;
  code: string | null;
  triggerType: string;
  discountType: string;
  discountValue: number | null;
  maxDiscountPaise: number | null;
  bundleQuantity: number | null;
  bundlePricePaise: number | null;
  minOrderPaise: number;
  combinable: boolean;
  priority: number;
  firstOrderOnly: boolean;
  loggedInOnly: boolean;
  usageLimit: number | null;
  usedCount: number;
  perCustomerLimit: number | null;
  customerUses: number;
  includeCategoryIds: number[];
  excludeCategoryIds: number[];
};

export type EngineContext = {
  isLoggedIn: boolean;
  isFirstOrder: boolean;
  shippingFeePaise: number;
  enteredCode: string | null;
};

export type AppliedPromo = {
  promotionId: number;
  name: string;
  code: string | null;
  discountType: string;
  amountPaise: number;
};

function listHas(list: number[], value: number | null) {
  if (value === null) {
    return false;
  }
  for (let i = 0; i < list.length; i++) {
    if (list[i] === value) {
      return true;
    }
  }
  return false;
}

// Exclude wins over include. Category OR its parent category counts.
function lineQualifies(line: EngineLine, promo: EnginePromo) {
  if (listHas(promo.excludeCategoryIds, line.categoryId) || listHas(promo.excludeCategoryIds, line.parentCategoryId)) {
    return false;
  }
  if (promo.includeCategoryIds.length === 0) {
    return true;
  }
  if (listHas(promo.includeCategoryIds, line.categoryId) || listHas(promo.includeCategoryIds, line.parentCategoryId)) {
    return true;
  }
  return false;
}

// Customer rules → null = OK, otherwise the reason
function checkCustomerRules(promo: EnginePromo, ctx: EngineContext) {
  if (promo.usageLimit !== null && promo.usedCount >= promo.usageLimit) {
    return "This offer has reached its usage limit";
  }
  if (promo.perCustomerLimit !== null && promo.customerUses >= promo.perCustomerLimit) {
    return "You've already used this offer";
  }
  if (promo.loggedInOnly === true && ctx.isLoggedIn === false) {
    return "Log in to use this offer";
  }
  if (promo.firstOrderOnly === true && ctx.isFirstOrder === false) {
    return "This offer is only for your first order";
  }
  return null;
}

// Calculates ONE item promo on the CURRENT remaining amounts (changes nothing)
function calculateItemPromo(promo: EnginePromo, lines: EngineLine[], remaining: number[]) {
  const indexes: number[] = [];
  let qualifyingOriginal = 0;
  let qualifyingRemaining = 0;

  for (let i = 0; i < lines.length; i++) {
    if (lineQualifies(lines[i], promo)) {
      indexes.push(i);
      qualifyingOriginal = qualifyingOriginal + lines[i].unitPaise * lines[i].quantity;
      qualifyingRemaining = qualifyingRemaining + remaining[i];
    }
  }

  if (indexes.length === 0) {
    return { amountPaise: 0, reason: "No items in your cart qualify for this offer", indexes: [], bases: [] };
  }
  if (qualifyingOriginal < promo.minOrderPaise) {
    return {
      amountPaise: 0,
      reason: "Add ₹" + toRupees(promo.minOrderPaise - qualifyingOriginal) + " more of qualifying items to get this offer",
      indexes: [],
      bases: []
    };
  }

  let amountPaise = 0;
  let bases: number[] = [];
  let baseIndexes: number[] = indexes;

  if (promo.discountType === "PERCENT") {
    amountPaise = Math.floor((qualifyingRemaining * (promo.discountValue as number)) / 100);
    if (promo.maxDiscountPaise !== null && amountPaise > promo.maxDiscountPaise) {
      amountPaise = promo.maxDiscountPaise;
    }
    for (let i = 0; i < indexes.length; i++) {
      bases.push(remaining[indexes[i]]);
    }
  } else if (promo.discountType === "FLAT") {
    amountPaise = Math.round((promo.discountValue as number) * 100);
    if (amountPaise > qualifyingRemaining) {
      amountPaise = qualifyingRemaining;
    }
    for (let i = 0; i < indexes.length; i++) {
      bases.push(remaining[indexes[i]]);
    }
  } else {
    // MULTI_BUY: "X items for ₹Y" — bundle the most expensive units first
    const bundleQuantity = promo.bundleQuantity as number;
    const units: { index: number; unitPaise: number }[] = [];
    for (let i = 0; i < indexes.length; i++) {
      for (let k = 0; k < lines[indexes[i]].quantity; k++) {
        units.push({ index: indexes[i], unitPaise: lines[indexes[i]].unitPaise });
      }
    }
    units.sort(function (a, b) {
      return b.unitPaise - a.unitPaise;
    });

    const bundles = Math.floor(units.length / bundleQuantity);
    if (bundles === 0) {
      return {
        amountPaise: 0,
        reason: "Add " + (bundleQuantity - units.length) + " more qualifying item(s) to get this offer",
        indexes: [],
        bases: []
      };
    }

    const bundledByIndex: number[] = [];
    for (let i = 0; i < lines.length; i++) {
      bundledByIndex.push(0);
    }
    let bundledTotal = 0;
    for (let u = 0; u < bundles * bundleQuantity; u++) {
      bundledTotal = bundledTotal + units[u].unitPaise;
      bundledByIndex[units[u].index] = bundledByIndex[units[u].index] + units[u].unitPaise;
    }

    amountPaise = bundledTotal - bundles * (promo.bundlePricePaise as number);
    if (amountPaise <= 0) {
      return { amountPaise: 0, reason: "This offer gives no extra saving on your cart", indexes: [], bases: [] };
    }

    // Only bundled lines share this discount
    baseIndexes = [];
    let baseTotal = 0;
    for (let i = 0; i < indexes.length; i++) {
      let base = bundledByIndex[indexes[i]];
      if (base > remaining[indexes[i]]) {
        base = remaining[indexes[i]];
      }
      if (base > 0) {
        baseIndexes.push(indexes[i]);
        bases.push(base);
        baseTotal = baseTotal + base;
      }
    }
    if (amountPaise > baseTotal) {
      amountPaise = baseTotal;
    }
  }

  return { amountPaise: amountPaise, reason: null, indexes: baseIndexes, bases: bases };
}

// Spread a discount across lines in proportion (needed later for per-item refunds)
function allocate(amountPaise: number, indexes: number[], bases: number[], remaining: number[]) {
  let totalBase = 0;
  for (let i = 0; i < bases.length; i++) {
    totalBase = totalBase + bases[i];
  }
  if (totalBase === 0) {
    return;
  }
  let given = 0;
  for (let i = 0; i < indexes.length; i++) {
    let share = 0;
    if (i === indexes.length - 1) {
      share = amountPaise - given;                         // last line gets the rounding leftover
    } else {
      share = Math.floor((amountPaise * bases[i]) / totalBase);
    }
    if (share > remaining[indexes[i]]) {
      share = remaining[indexes[i]];
    }
    remaining[indexes[i]] = remaining[indexes[i]] - share;
    given = given + share;
  }
}

function toApplied(promo: EnginePromo, amountPaise: number): AppliedPromo {
  return {
    promotionId: promo.id,
    name: promo.name,
    code: promo.code,
    discountType: promo.discountType,
    amountPaise: amountPaise
  };
}

// ================= THE ENGINE =================
export function calculatePromotions(lines: EngineLine[], promos: EnginePromo[], ctx: EngineContext) {
  function freshRemaining() {
    const values: number[] = [];
    for (let i = 0; i < lines.length; i++) {
      values.push(lines[i].unitPaise * lines[i].quantity);
    }
    return values;
  }

  let itemsSubtotalPaise = 0;
  const startValues = freshRemaining();
  for (let i = 0; i < startValues.length; i++) {
    itemsSubtotalPaise = itemsSubtotalPaise + startValues[i];
  }

  // Which promo matches the typed code?
  let codeMessage: string | null = null;
  let enteredPromo: EnginePromo | null = null;
  if (ctx.enteredCode !== null) {
    for (let i = 0; i < promos.length; i++) {
      const code = promos[i].code;
      if (code !== null && code.toUpperCase() === ctx.enteredCode.trim().toUpperCase()) {
        enteredPromo = promos[i];
      }
    }
    if (enteredPromo === null) {
      codeMessage = "This code is invalid or has expired";
    }
  }

  // Step 1: customer rules → split item vs shipping promos
  const itemCandidates: EnginePromo[] = [];
  const shippingCandidates: EnginePromo[] = [];
  for (let i = 0; i < promos.length; i++) {
    const reason = checkCustomerRules(promos[i], ctx);
    if (reason !== null) {
      if (promos[i] === enteredPromo) {
        codeMessage = reason;
      }
    } else if (promos[i].discountType === "FREE_SHIPPING") {
      shippingCandidates.push(promos[i]);
    } else {
      itemCandidates.push(promos[i]);
    }
  }

  // Step 2: what each item promo is worth on its own
  const qualifying: { promo: EnginePromo; standalone: number }[] = [];
  for (let i = 0; i < itemCandidates.length; i++) {
    const result = calculateItemPromo(itemCandidates[i], lines, freshRemaining());
    if (result.reason !== null) {
      if (itemCandidates[i] === enteredPromo) {
        codeMessage = result.reason;
      }
    } else {
      qualifying.push({ promo: itemCandidates[i], standalone: result.amountPaise });
    }
  }
  qualifying.sort(function (a, b) {
    return b.promo.priority - a.promo.priority;
  });

  // Step 3 — Option A: stack ALL combinable promos, one after another
  const remainingA = freshRemaining();
  let appliedA: AppliedPromo[] = [];
  let totalA = 0;
  for (let i = 0; i < qualifying.length; i++) {
    if (qualifying[i].promo.combinable === true) {
      const result = calculateItemPromo(qualifying[i].promo, lines, remainingA);
      if (result.reason === null && result.amountPaise > 0) {
        allocate(result.amountPaise, result.indexes, result.bases, remainingA);
        appliedA.push(toApplied(qualifying[i].promo, result.amountPaise));
        totalA = totalA + result.amountPaise;
      }
    }
  }

  // Step 3 — Option B: the single best NON-combinable promo
  let bestB: { promo: EnginePromo; standalone: number } | null = null;
  for (let i = 0; i < qualifying.length; i++) {
    if (qualifying[i].promo.combinable === false) {
      if (bestB === null || qualifying[i].standalone > bestB.standalone) {
        bestB = qualifying[i];
      }
    }
  }

  // Step 4: best deal for the customer
  let appliedItems = appliedA;
  let itemDiscountPaise = totalA;
  if (bestB !== null && bestB.standalone > totalA) {
    appliedItems = [toApplied(bestB.promo, bestB.standalone)];
    itemDiscountPaise = bestB.standalone;
  }

  // Step 5: shipping slot (only one, combines with item offers)
  let shippingDiscountPaise = 0;
  let appliedShipping: AppliedPromo | null = null;
  if (ctx.shippingFeePaise > 0) {
    let bestShipping: EnginePromo | null = null;
    for (let i = 0; i < shippingCandidates.length; i++) {
      let qualifyingOriginal = 0;
      for (let j = 0; j < lines.length; j++) {
        if (lineQualifies(lines[j], shippingCandidates[i])) {
          qualifyingOriginal = qualifyingOriginal + lines[j].unitPaise * lines[j].quantity;
        }
      }
      if (qualifyingOriginal > 0 && qualifyingOriginal >= shippingCandidates[i].minOrderPaise) {
        if (bestShipping === null || shippingCandidates[i].priority > bestShipping.priority) {
          bestShipping = shippingCandidates[i];
        }
      } else if (shippingCandidates[i] === enteredPromo) {
        codeMessage = "Add ₹" + toRupees(shippingCandidates[i].minOrderPaise - qualifyingOriginal) + " more to get free shipping";
      }
    }
    if (bestShipping !== null) {
      shippingDiscountPaise = ctx.shippingFeePaise;
      appliedShipping = toApplied(bestShipping, ctx.shippingFeePaise);
    }
  } else if (enteredPromo !== null && enteredPromo.discountType === "FREE_SHIPPING" && codeMessage === null) {
    codeMessage = "Shipping is already free";
  }

  const applied: AppliedPromo[] = [];
  for (let i = 0; i < appliedItems.length; i++) {
    applied.push(appliedItems[i]);
  }
  if (appliedShipping !== null) {
    applied.push(appliedShipping);
  }

  // Step 6: explain the typed code
  let codeApplied = false;
  if (enteredPromo !== null && codeMessage === null) {
    for (let i = 0; i < applied.length; i++) {
      if (applied[i].promotionId === enteredPromo.id) {
        codeApplied = true;
      }
    }
    if (codeApplied === true) {
      codeMessage = "Code " + enteredPromo.code + " applied";
    } else if (enteredPromo.discountType === "FREE_SHIPPING") {
      codeMessage = "Free shipping is already applied";
    } else {
      codeMessage = "This code can't be combined with a better offer already applied";
    }
  }

  return {
    itemsSubtotalPaise: itemsSubtotalPaise,
    itemDiscountPaise: itemDiscountPaise,
    shippingFeePaise: ctx.shippingFeePaise,
    shippingDiscountPaise: shippingDiscountPaise,
    totalPaise: itemsSubtotalPaise - itemDiscountPaise + ctx.shippingFeePaise - shippingDiscountPaise,
    applied: applied,
    codeApplied: codeApplied,
    codeMessage: codeMessage
  };
}

// Graceful degradation: plain prices, no promos
export function priceWithoutPromos(lines: EngineLine[], shippingFeePaise: number) {
  let itemsSubtotalPaise = 0;
  for (let i = 0; i < lines.length; i++) {
    itemsSubtotalPaise = itemsSubtotalPaise + lines[i].unitPaise * lines[i].quantity;
  }
  return {
    itemsSubtotalPaise: itemsSubtotalPaise,
    itemDiscountPaise: 0,
    shippingFeePaise: shippingFeePaise,
    shippingDiscountPaise: 0,
    totalPaise: itemsSubtotalPaise + shippingFeePaise,
    applied: [] as AppliedPromo[],
    codeApplied: false,
    codeMessage: null as string | null
  };
}