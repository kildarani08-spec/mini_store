// GST for apparel & footwear (India, prices INCLUDE GST)
// ≤ ₹2,500 per piece (value before GST) → 5%, above → 18%
export const GST_LOW_RATE = 5;
export const GST_HIGH_RATE = 18;
export const GST_PIECE_LIMIT = 2500;

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

// One piece's price (with GST) → its rate
export function rateForPiece(pricePerPiece: number) {
  const valueBeforeTax = pricePerPiece * 100 / (100 + GST_LOW_RATE);
  if (valueBeforeTax <= GST_PIECE_LIMIT) {
    return GST_LOW_RATE;
  }
  return GST_HIGH_RATE;
}

// GST hidden inside an amount: 1499 at 5% → 71.38
function taxInside(amount: number, rate: number) {
  return round2(amount * rate / (100 + rate));
}

type GstInput = {
  lines: { lineTotal: number; quantity: number }[];
  discount: number;          // order discount (promo)
  shippingCharge: number;    // shipping fee − shipping discount
  sameState: boolean;        // customer state === warehouse state
};

export function calculateGst(input: GstInput) {
  // 1. Total of all lines (to share the discount fairly)
  let itemsTotal = 0;
  for (let i = 0; i < input.lines.length; i++) {
    itemsTotal = itemsTotal + input.lines[i].lineTotal;
  }

  // 2. Each line: its share of the discount → net amount → rate → tax
  const lines = [];
  let discountLeft = input.discount;
  let highestRate = 0;
  let totalTax = 0;
  let taxableTotal = 0;

  for (let i = 0; i < input.lines.length; i++) {
    const line = input.lines[i];
    let share = 0;
    if (itemsTotal > 0) {
      if (i === input.lines.length - 1) {
        share = round2(discountLeft);                         // last line takes what's left (no paise lost)
      } else {
        share = round2(input.discount * line.lineTotal / itemsTotal);
      }
    }
    discountLeft = discountLeft - share;

    const net = round2(line.lineTotal - share);               // what the customer really pays for this line
    const rate = rateForPiece(net / line.quantity);           // rate decided per piece
    const tax = taxInside(net, rate);
    const taxable = round2(net - tax);

    if (rate > highestRate) {
      highestRate = rate;
    }
    totalTax = totalTax + tax;
    taxableTotal = taxableTotal + taxable;
    lines.push({ rate: rate, net: net, taxable: taxable, tax: tax });
  }

  // 3. Shipping follows the main goods' rate (we use the highest item rate)
  const shippingTax = taxInside(input.shippingCharge, highestRate);
  totalTax = round2(totalTax + shippingTax);
  taxableTotal = round2(taxableTotal + input.shippingCharge - shippingTax);

  // 4. Same state → split CGST + SGST; other state → IGST
  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  let taxType = "INTER";
  if (input.sameState) {
    cgst = round2(totalTax / 2);
    sgst = round2(totalTax - cgst);
    taxType = "INTRA";
  } else {
    igst = totalTax;
  }

  return {
    lines: lines,
    shippingTax: shippingTax,
    taxableTotal: taxableTotal,
    totalTax: totalTax,
    cgst: cgst,
    sgst: sgst,
    igst: igst,
    taxType: taxType
  };
}