import "server-only";
import { z } from "zod";
import type { PlanCycle } from "@/generated/prisma/client";
import { db, type Tx } from "./db";
import { notify } from "./notify";
import {
  CYCLE_LABEL,
  effectivePlan,
  extendPlan,
  FREE_LIMIT_MESSAGE,
  invoiceAllowed,
  monthStartIST,
  PLAN_PRICES,
  rupees,
  type PlanFields,
} from "./plans";
import { UserError } from "./user-error";

/**
 * Subscriptions and the Plugin shop, paid directly to us (no gateway yet): the customer reports a
 * payment (billing_request), a platform admin confirms it, and the plan or plugin turns on.
 */

export const PLAN_FIELDS = { plan: true, planCycle: true, planEndsAt: true, trialEndsAt: true } as const;

export async function companyPlan(companyId: string, client: Tx | typeof db = db) {
  const c = await client.company.findUniqueOrThrow({ where: { id: companyId }, select: PLAN_FIELDS });
  return { ...c, effective: effectivePlan(c) };
}

/* ---------- Free plan limit ---------- */

export const invoicesThisMonth = (companyId: string, client: Tx | typeof db = db) =>
  client.document.count({ where: { companyId, type: "INVOICE", createdAt: { gte: monthStartIST() } } });

/** Before creating an invoice: the Free plan allows FREE_INVOICES_PER_MONTH a month. */
export async function assertInvoiceAllowed(tx: Tx, companyId: string) {
  const { effective } = await companyPlan(companyId, tx);
  if (effective.unlimited) return;
  if (!invoiceAllowed(effective, await invoicesThisMonth(companyId, tx))) throw new UserError(FREE_LIMIT_MESSAGE);
}

/* ---------- How to pay (set by the super admin) ---------- */

const PAYMENT_KEY = "billing.payment";

export const paymentDetailsSchema = z.object({
  payeeName: z.string().trim().max(100).default(""),
  upiId: z.string().trim().max(100).default(""),
  bankName: z.string().trim().max(100).default(""),
  accountNumber: z.string().trim().max(40).default(""),
  ifsc: z.string().trim().toUpperCase().max(20).default(""),
  phone: z.string().trim().max(30).default(""),
  note: z.string().trim().max(1000).default(""),
});
export type PaymentDetails = z.output<typeof paymentDetailsSchema>;

export async function getPaymentDetails(): Promise<PaymentDetails> {
  const row = await db.systemState.findUnique({ where: { key: PAYMENT_KEY } }).catch(() => null);
  return paymentDetailsSchema.parse(row?.value ?? {});
}

export async function savePaymentDetails(raw: unknown) {
  const value = paymentDetailsSchema.parse(raw);
  await db.systemState.upsert({ where: { key: PAYMENT_KEY }, create: { key: PAYMENT_KEY, value }, update: { value } });
  return value;
}

/* ---------- Requests ---------- */

export const requestInput = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("PLAN"),
    cycle: z.enum(["MONTHLY", "YEARLY"]),
    reference: z.string().trim().min(4, "Enter the payment reference (UTR / transaction ID)").max(100),
    note: z.string().trim().max(500).default(""),
  }),
  z.object({
    kind: z.literal("PLUGIN"),
    pluginId: z.string().min(1).max(64),
    reference: z.string().trim().min(4, "Enter the payment reference (UTR / transaction ID)").max(100),
    note: z.string().trim().max(500).default(""),
  }),
]);

export const itemLabel = (r: { kind: "PLAN" | "PLUGIN"; cycle: PlanCycle | null; pluginName?: string | null }) =>
  r.kind === "PLAN" ? `Business plan (${CYCLE_LABEL[r.cycle ?? "MONTHLY"].toLowerCase()})` : `${r.pluginName ?? "Plugin"} plugin`;

const pluginName = (manifest: unknown, fallback: string) => ((manifest ?? {}) as { name?: string }).name || fallback;

/** A customer reports a payment. One open request per plan / plugin at a time. */
export async function createRequest(companyId: string, userId: string, raw: z.input<typeof requestInput>) {
  const v = requestInput.parse(raw);
  const company = await db.company.findUniqueOrThrow({ where: { id: companyId }, select: { legalName: true, tradeName: true, ...PLAN_FIELDS } });
  let amount: number;
  let name: string | null = null;
  if (v.kind === "PLAN") {
    if (company.plan === "ENTERPRISE") throw new UserError("You're on the Enterprise plan; contact us to change it");
    const open = await db.billingRequest.count({ where: { companyId, kind: "PLAN", status: "REQUESTED" } });
    if (open) throw new UserError("You already have a plan payment waiting for confirmation");
    amount = PLAN_PRICES[v.cycle];
  } else {
    if (!effectivePlan(company).paid) throw new UserError("Plugins are sold to Business plan customers. Upgrade to Business first.");
    const plugin = await db.plugin.findUnique({ where: { id: v.pluginId }, select: { id: true, name: true, price: true, status: true, manifest: true } });
    if (!plugin || plugin.price == null || plugin.status !== "INSTALLED") throw new UserError("That plugin isn't for sale");
    const cp = await db.companyPlugin.findUnique({ where: { companyId_pluginId: { companyId, pluginId: plugin.id } }, select: { purchasedAt: true } });
    if (cp?.purchasedAt) throw new UserError("You already own this plugin");
    const open = await db.billingRequest.count({ where: { companyId, kind: "PLUGIN", pluginId: plugin.id, status: "REQUESTED" } });
    if (open) throw new UserError("Your payment for this plugin is already waiting for confirmation");
    amount = plugin.price;
    name = pluginName(plugin.manifest, plugin.name);
  }
  const req = await db.billingRequest.create({
    data: {
      companyId,
      kind: v.kind,
      cycle: v.kind === "PLAN" ? v.cycle : null,
      pluginId: v.kind === "PLUGIN" ? v.pluginId : null,
      amount,
      reference: v.reference,
      customerNote: v.note,
      requestedBy: userId,
    },
  });
  const { adminsWith } = await import("./admin"); // lazy: admin.ts pulls in auth and request headers
  const admins = await adminsWith("subscriptions.manage").catch(() => []);
  await notify("billing.request", {
    recipients: admins,
    url: "/admin/subscriptions",
    vars: {
      companyName: company.tradeName || company.legalName,
      item: itemLabel({ kind: v.kind, cycle: req.cycle, pluginName: name }),
      amount: rupees(amount),
      reference: v.reference,
    },
  });
  return req;
}

export async function cancelRequest(companyId: string, id: string) {
  const r = await db.billingRequest.updateMany({ where: { id, companyId, status: "REQUESTED" }, data: { status: "CANCELLED" } });
  if (r.count !== 1) throw new UserError("That request can't be cancelled any more");
}

/** Gives the company a plugin for life (bought or a gift), and makes sure it can run. */
export async function grantPlugin(tx: Tx, companyId: string, pluginId: string, by: string) {
  await tx.companyPlugin.upsert({
    where: { companyId_pluginId: { companyId, pluginId } },
    create: { companyId, pluginId, allowed: true, blocked: false, purchasedAt: new Date(), enabledBy: by },
    update: { allowed: true, blocked: false, purchasedAt: new Date(), planLapsed: false },
  });
}

/** A platform admin confirms the payment: the plan is extended or the plugin is added. */
export async function confirmRequest(id: string, adminEmail: string, adminNote = "") {
  const result = await db.$transaction(async (tx) => {
    const req = await tx.billingRequest.findUnique({ where: { id } });
    if (!req) throw new UserError("Request not found");
    if (req.status !== "REQUESTED") throw new UserError(`This request is already ${req.status.toLowerCase()}`);
    let detail: string;
    let periodEndsAt: Date | null = null;
    let name: string | null = null;
    if (req.kind === "PLAN") {
      const c = await tx.company.findUniqueOrThrow({ where: { id: req.companyId }, select: PLAN_FIELDS });
      const current = effectivePlan(c);
      // Renewing early stacks onto the paid end date; the trial doesn't count as paid time.
      periodEndsAt = extendPlan(current.kind === "BUSINESS" ? c.planEndsAt : null, req.cycle ?? "MONTHLY");
      await tx.company.update({ where: { id: req.companyId }, data: { plan: c.plan === "ENTERPRISE" ? "ENTERPRISE" : "BUSINESS", planCycle: req.cycle, planEndsAt: periodEndsAt } });
      await tx.companyPlugin.updateMany({ where: { companyId: req.companyId, planLapsed: true }, data: { planLapsed: false } });
      detail = `Your Business plan is active until ${fmtDate(periodEndsAt)}.`;
    } else {
      const plugin = await tx.plugin.findUnique({ where: { id: req.pluginId ?? "" }, select: { name: true, manifest: true } });
      if (!plugin) throw new UserError("That plugin no longer exists");
      name = pluginName(plugin.manifest, plugin.name);
      await grantPlugin(tx, req.companyId, req.pluginId!, adminEmail);
      detail = `${name} is yours for life. Turn it on in Settings → Plugins.`;
    }
    await tx.billingRequest.update({ where: { id }, data: { status: "CONFIRMED", decidedBy: adminEmail, decidedAt: new Date(), adminNote: adminNote.slice(0, 500), periodEndsAt } });
    return { req, detail, name };
  });
  await notifyDecision("billing.confirmed", result.req, result.detail, result.name);
  return result;
}

export async function rejectRequest(id: string, adminEmail: string, reason: string) {
  const req = await db.billingRequest.findUnique({ where: { id } });
  if (!req) throw new UserError("Request not found");
  if (req.status !== "REQUESTED") throw new UserError(`This request is already ${req.status.toLowerCase()}`);
  const why = reason.trim().slice(0, 500) || "We couldn't find this payment.";
  await db.billingRequest.update({ where: { id }, data: { status: "REJECTED", decidedBy: adminEmail, decidedAt: new Date(), adminNote: why } });
  const plugin = req.pluginId ? await db.plugin.findUnique({ where: { id: req.pluginId }, select: { name: true, manifest: true } }) : null;
  await notifyDecision("billing.rejected", req, `${why} Contact us if you have paid.`, plugin ? pluginName(plugin.manifest, plugin.name) : null);
}

async function notifyDecision(type: "billing.confirmed" | "billing.rejected", req: { companyId: string; kind: "PLAN" | "PLUGIN"; cycle: PlanCycle | null; amount: number }, detail: string, name: string | null) {
  await notify(type, {
    companyId: req.companyId,
    permissions: ["company.settings"],
    url: `/c/${req.companyId}/settings/billing`,
    vars: { item: itemLabel({ kind: req.kind, cycle: req.cycle, pluginName: name }), amount: rupees(req.amount), detail },
  });
}

export const fmtDate = (d: Date) => d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });

/* ---------- Admin changes ---------- */

export const adminPlanInput = z.object({
  plan: z.enum(["FREE", "BUSINESS", "ENTERPRISE"]),
  planEndsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")).default(""),
  trialEndsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")).default(""),
});

/** End of that day in India. */
const endOfDayIST = (date: string) => new Date(new Date(`${date}T23:59:59.999+05:30`).getTime());

export async function adminSetPlan(companyId: string, raw: z.input<typeof adminPlanInput>) {
  const v = adminPlanInput.parse(raw);
  if (v.plan === "BUSINESS" && !v.planEndsAt) throw new UserError("Business needs an end date");
  const data: Partial<PlanFields> = {
    plan: v.plan,
    planEndsAt: v.planEndsAt ? endOfDayIST(v.planEndsAt) : null,
    trialEndsAt: v.trialEndsAt ? endOfDayIST(v.trialEndsAt) : null,
  };
  await db.company.update({ where: { id: companyId }, data });
  await syncPlanLapses(companyId);
  return data;
}

/* ---------- Bought plugins follow the plan ---------- */

/**
 * Bought plugins pause while the company has no paid plan and come back when it renews. Runs from the
 * cron tick (and after admin changes); cheap and indexed by company.
 */
export async function syncPlanLapses(companyId?: string) {
  const now = new Date();
  const companies = await db.company.findMany({
    where: { ...(companyId && { id: companyId }), plugins: { some: { purchasedAt: { not: null } } } },
    select: { id: true, ...PLAN_FIELDS },
  });
  let paused = 0;
  let resumed = 0;
  for (const c of companies) {
    const lapsed = !effectivePlan(c, now).paid;
    const r = await db.companyPlugin.updateMany({ where: { companyId: c.id, purchasedAt: { not: null }, planLapsed: !lapsed }, data: { planLapsed: lapsed } });
    if (lapsed) paused += r.count;
    else resumed += r.count;
  }
  return { paused, resumed };
}

/* ---------- Daily: plan ending reminders ---------- */

/** Owners hear 7 days and 1 day before the plan or trial ends, and on the day. */
export async function planExpiryReminders(now = new Date()) {
  const soon = new Date(now.getTime() + 8 * 864e5);
  const companies = await db.company.findMany({
    where: { suspendedAt: null, OR: [{ planEndsAt: { gt: now, lt: soon } }, { trialEndsAt: { gt: now, lt: soon } }] },
    select: { id: true, ...PLAN_FIELDS },
  });
  let notified = 0;
  const today = istDate(now);
  for (const c of companies) {
    const e = effectivePlan(c, now);
    if (!e.endsAt || e.kind === "FREE") continue;
    const days = Math.round((Date.parse(istDate(e.endsAt)) - Date.parse(today)) / 864e5);
    const when = days === 7 ? "in 7 days" : days === 1 ? "tomorrow" : days === 0 ? "today" : null;
    if (!when) continue;
    notified += await notify("plan.expiring", {
      companyId: c.id,
      permissions: ["company.settings"],
      url: `/c/${c.id}/settings/billing`,
      vars: { planName: e.kind === "TRIAL" ? "Business trial" : e.kind === "ENTERPRISE" ? "Enterprise" : "Business", endDate: fmtDate(e.endsAt), when },
    });
  }
  return notified;
}

const istDate = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
