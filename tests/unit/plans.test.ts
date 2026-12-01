import { describe, expect, it } from "vitest";
import { isPluginActive } from "@/lib/plugins/access";
import { daysLeft, effectivePlan, extendPlan, FREE_INVOICES_PER_MONTH, invoiceAllowed, monthStartIST, PLAN_PRICES } from "@/lib/plans";
import { planPrice, PLANS } from "@/lib/site";

const now = new Date("2026-12-01T06:00:00Z");
const days = (n: number) => new Date(now.getTime() + n * 864e5);

describe("effectivePlan", () => {
  it("a new company is on the trial (Business, not paid)", () => {
    expect(effectivePlan({ plan: "FREE", planEndsAt: null, trialEndsAt: days(30) }, now)).toMatchObject({ kind: "TRIAL", unlimited: true, paid: false });
  });
  it("after the trial: Free", () => {
    expect(effectivePlan({ plan: "FREE", planEndsAt: null, trialEndsAt: days(-1) }, now)).toMatchObject({ kind: "FREE", unlimited: false, paid: false });
  });
  it("paid Business while the end date is ahead, Free after it", () => {
    expect(effectivePlan({ plan: "BUSINESS", planEndsAt: days(10), trialEndsAt: null }, now)).toMatchObject({ kind: "BUSINESS", paid: true });
    expect(effectivePlan({ plan: "BUSINESS", planEndsAt: days(-1), trialEndsAt: null }, now).kind).toBe("FREE");
  });
  it("paid Business beats a running trial", () => {
    expect(effectivePlan({ plan: "BUSINESS", planEndsAt: days(300), trialEndsAt: days(5) }, now).kind).toBe("BUSINESS");
  });
  it("Enterprise with no end date never lapses", () => {
    expect(effectivePlan({ plan: "ENTERPRISE", planEndsAt: null, trialEndsAt: null }, now)).toMatchObject({ kind: "ENTERPRISE", paid: true, endsAt: null });
  });
});

describe("extendPlan", () => {
  it("renewing early adds to the current end date", () => {
    expect(extendPlan(new Date("2026-12-20T00:00:00Z"), "MONTHLY", now).toISOString()).toBe("2027-01-20T00:00:00.000Z");
    expect(extendPlan(new Date("2026-12-20T00:00:00Z"), "YEARLY", now).toISOString()).toBe("2027-12-20T00:00:00.000Z");
  });
  it("renewing late (or the first time) starts from now", () => {
    expect(extendPlan(new Date("2026-11-01T00:00:00Z"), "MONTHLY", now).toISOString()).toBe("2027-01-01T06:00:00.000Z");
    expect(extendPlan(null, "YEARLY", now).toISOString()).toBe("2027-12-01T06:00:00.000Z");
  });
});

describe("Free plan invoice limit", () => {
  it("allows up to the limit, then refuses", () => {
    expect(invoiceAllowed({ unlimited: false }, FREE_INVOICES_PER_MONTH - 1)).toBe(true);
    expect(invoiceAllowed({ unlimited: false }, FREE_INVOICES_PER_MONTH)).toBe(false);
    expect(invoiceAllowed({ unlimited: true }, 10_000)).toBe(true);
  });
  it("months start at midnight India time", () => {
    expect(monthStartIST(new Date("2026-12-01T06:00:00Z")).toISOString()).toBe("2026-11-30T18:30:00.000Z");
    // 31 Dec 20:00 UTC is already 1 Jan in India.
    expect(monthStartIST(new Date("2026-12-31T20:00:00Z")).toISOString()).toBe("2026-12-31T18:30:00.000Z");
  });
});

describe("daysLeft", () => {
  it("counts whole days, 0 on the last day", () => {
    expect(daysLeft(days(7.5), now)).toBe(7);
    expect(daysLeft(days(0.2), now)).toBe(0);
  });
});

describe("bought plugins pause while the plan has lapsed", () => {
  const p = { status: "INSTALLED" as const, availability: "SELECTED" as const, defaultEnabled: true };
  const cp = { allowed: true, blocked: false, enabled: true, pausedReason: null };
  it("active normally, paused when planLapsed", () => {
    expect(isPluginActive(p, { ...cp, planLapsed: false })).toBe(true);
    expect(isPluginActive(p, { ...cp, planLapsed: true })).toBe(false);
  });
});

describe("website prices follow plans.ts", () => {
  it("Business: ₹99 a month, ₹984 a year (₹82 a month)", () => {
    const business = PLANS.find((x) => x.id === "business")!;
    expect(planPrice(business, "monthly")).toEqual({ perMonth: PLAN_PRICES.MONTHLY, billed: 99 });
    expect(planPrice(business, "yearly")).toEqual({ perMonth: 82, billed: 984 });
  });
});
