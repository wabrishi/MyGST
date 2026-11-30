import { describe, expect, it } from "vitest";
import { formatINR } from "@/lib/gst/calc";
import { uqcFor } from "@/lib/gst/uqc";
import { productSchema } from "@/lib/validation";
import { isValidGstin } from "@/plugins/lead-manager/model";

describe("fixes from the QA report", () => {
  it("reports services as NA and unknown units as OTH in the HSN summary", () => {
    expect(uqcFor("998311", "NOS")).toBe("NA");
    expect(uqcFor("3242", "kgs")).toBe("KGS");
    expect(uqcFor("3242", "HRS")).toBe("OTH");
  });

  it("accepts HSN/SAC of 4, 6 or 8 digits only", () => {
    for (const hsn of ["3242", "324210", "32421000", ""]) expect(productSchema.safeParse({ name: "x", hsnSac: hsn, gstRate: 18 }).success, hsn).toBe(true);
    for (const hsn of ["324", "32423", "3242100", "324210001"]) expect(productSchema.safeParse({ name: "x", hsnSac: hsn, gstRate: 18 }).success, hsn).toBe(false);
  });

  it("puts the minus sign before the rupee symbol", () => {
    expect(formatINR(-400000)).toBe("−₹4,000.00");
    expect(formatINR(400000)).toBe("₹4,000.00");
  });

  it("checks lead GSTINs like the party form", () => {
    expect(isValidGstin("27AAACQ1234A1Z4")).toBe(true);
    expect(isValidGstin("ABC123")).toBe(false);
    expect(isValidGstin("27AAACQ1234A1Z5")).toBe(false); // wrong check digit
  });
});
