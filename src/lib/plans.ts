/**
 * Plans and their rules. Pure module (safe in client components); prices and limits are edited here.
 *
 *   FREE        50 invoices a month, everything else included; can browse but not buy shop plugins.
 *   TRIAL       Business for the first TRIAL_DAYS of a company; can't buy shop plugins.
 *   BUSINESS    Paid (₹99/month or ₹984/year + GST): unlimited invoices, can buy shop plugins.
 *   ENTERPRISE  Custom, set by a platform admin.
 *
 * Payment is made directly to us; a platform admin confirms each request (src/lib/billing.ts).
 */

export const PLAN_PRICES = { MONTHLY: 99, YEARLY: 984 } as const;
export const FREE_INVOICES_PER_MONTH = 50;
export const TRIAL_DAYS = 30;
export const GST_RATE = 18;

export type Cycle = keyof typeof PLAN_PRICES;
export type StoredPlan = "FREE" | "BUSINESS" | "ENTERPRISE";
export type EffectivePlanKind = "FREE" | "TRIAL" | "BUSINESS" | "ENTERPRISE";

export const PLAN_LABEL: Record<EffectivePlanKind, string> = {
  FREE: "Free",
  TRIAL: "Business trial",
  BUSINESS: "Business",
  ENTERPRISE: "Enterprise",
};
export const CYCLE_LABEL: Record<Cycle, string> = { MONTHLY: "Monthly", YEARLY: "Yearly" };

export interface PlanFields {
  plan: StoredPlan;
  planEndsAt: Date | null;
  trialEndsAt: Date | null;
}

export interface EffectivePlan {
  kind: EffectivePlanKind;
  /** When the current plan or trial ends (null: no end). */
  endsAt: Date | null;
  /** Business features: unlimited invoices. */
  unlimited: boolean;
  /** Paid plan: may buy shop plugins; bought plugins run. */
  paid: boolean;
}

export function effectivePlan(c: PlanFields, now = new Date()): EffectivePlan {
  if (c.plan === "ENTERPRISE" && (!c.planEndsAt || c.planEndsAt > now)) return { kind: "ENTERPRISE", endsAt: c.planEndsAt, unlimited: true, paid: true };
  if (c.plan !== "FREE" && c.planEndsAt && c.planEndsAt > now) return { kind: "BUSINESS", endsAt: c.planEndsAt, unlimited: true, paid: true };
  if (c.trialEndsAt && c.trialEndsAt > now) return { kind: "TRIAL", endsAt: c.trialEndsAt, unlimited: true, paid: false };
  return { kind: "FREE", endsAt: null, unlimited: false, paid: false };
}

/** New end date after paying for one cycle: renewing early adds to the current end, renewing late starts now. */
export function extendPlan(currentEnd: Date | null, cycle: Cycle, now = new Date()) {
  const from = currentEnd && currentEnd > now ? new Date(currentEnd) : new Date(now);
  if (cycle === "MONTHLY") from.setUTCMonth(from.getUTCMonth() + 1);
  else from.setUTCFullYear(from.getUTCFullYear() + 1);
  return from;
}

export const trialEnd = (now = new Date()) => new Date(now.getTime() + TRIAL_DAYS * 864e5);

/** The start of the current calendar month in India, as a UTC instant. */
export function monthStartIST(now = new Date()) {
  const ist = new Date(now.getTime() + 330 * 60_000);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - 330 * 60_000);
}

/** Whole days from now until a date (0 on the last day, negative once past). */
export const daysLeft = (end: Date, now = new Date()) => Math.ceil((end.getTime() - now.getTime()) / 864e5) - 1;

/** May another invoice be created this month? */
export const invoiceAllowed = (plan: Pick<EffectivePlan, "unlimited">, usedThisMonth: number) => plan.unlimited || usedThisMonth < FREE_INVOICES_PER_MONTH;

export const FREE_LIMIT_MESSAGE = `The Free plan includes ${FREE_INVOICES_PER_MONTH} invoices a month. Upgrade to Business for unlimited invoices.`;

export const withGst = (rupees: number) => Math.round(rupees * (100 + GST_RATE)) / 100;
export const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
