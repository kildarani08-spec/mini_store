import { describe, it, expect } from "vitest";
import { calculateGst, rateForPiece } from "./gst";

describe("GST", function () {
  it("cheap item is 5%, expensive item is 18%", function () {
    expect(rateForPiece(1499)).toBe(5);
    expect(rateForPiece(3000)).toBe(18);
  });

  it("same state → CGST + SGST", function () {
    const result = calculateGst({ lines: [{ lineTotal: 1499, quantity: 1 }], discount: 0, shippingCharge: 0, sameState: true });
    expect(result.totalTax).toBe(71.38);
    expect(result.cgst).toBe(35.69);
    expect(result.sgst).toBe(35.69);
    expect(result.igst).toBe(0);
    expect(result.taxableTotal).toBe(1427.62);
  });

  it("other state → IGST at 18%", function () {
    const result = calculateGst({ lines: [{ lineTotal: 3000, quantity: 1 }], discount: 0, shippingCharge: 0, sameState: false });
    expect(result.igst).toBe(457.63);
    expect(result.cgst).toBe(0);
  });

  it("discount is shared by value, and each line keeps its own rate", function () {
    const result = calculateGst({
      lines: [{ lineTotal: 1000, quantity: 1 }, { lineTotal: 3000, quantity: 1 }],
      discount: 400, shippingCharge: 0, sameState: false
    });
    expect(result.lines[0].net).toBe(900);     // 100 of the discount
    expect(result.lines[1].net).toBe(2700);    // 300 of the discount
    expect(result.lines[0].rate).toBe(5);
    expect(result.lines[1].rate).toBe(18);
    expect(result.totalTax).toBe(454.72);
  });

  it("shipping charge is taxed at the item rate", function () {
    const result = calculateGst({ lines: [{ lineTotal: 500, quantity: 1 }], discount: 0, shippingCharge: 99, sameState: true });
    expect(result.shippingTax).toBe(4.71);
  });
});