/**
 * Notification types: the catalog (defaults live here), the super admin's settings merged over it, and
 * the pure rules used by src/lib/notify.ts. Pure module, safe in client components.
 *
 * In-app text uses the email template syntax ({{name}}, {{#if name}}…{{/if}}); values are plain text.
 */

import type { TemplateKey } from "./email-templates";

export type NotificationType =
  | "share.received"
  | "share.accepted"
  | "share.rejected"
  | "share.withdrawn"
  | "reminder.overdue"
  | "reminder.gst_due"
  | "announcement"
  | "billing.request"
  | "billing.confirmed"
  | "billing.rejected"
  | "plan.expiring";

export type Audience = "OWNERS" | "ACCESS";

export interface NotificationTypeDef {
  key: NotificationType;
  group: "Sharing" | "Reminders" | "Billing" | "Platform";
  label: string;
  description: string;
  /** Who it's for when the audience is "Everyone with access" (owners hold every permission). */
  who: string;
  vars: Record<string, { help: string; sample: string }>;
  title: string;
  body: string;
  emailTemplate: TemplateKey;
  defaults: { inApp: boolean; email: boolean; audience: Audience; userCanMute: boolean };
  /** Announcements: audience and channels are chosen per message, not here. */
  perMessage?: boolean;
}

const share = {
  fromCompany: { help: "The other business", sample: "Sharma Traders" },
  docType: { help: "invoice, payment, purchase order…", sample: "invoice" },
  number: { help: "Document number or payment reference", sample: "INV/26-27/0042" },
  total: { help: "Amount", sample: "₹6,667.00" },
};

export const NOTIFICATION_TYPES: NotificationTypeDef[] = [
  {
    key: "share.received",
    group: "Sharing",
    label: "Document or payment received",
    description: "Another business on MyGSTBook sent this company an invoice, note, quotation, purchase order or payment.",
    who: "Members who can see that kind of document in Received",
    vars: share,
    title: "{{fromCompany}} sent you {{docType}} {{number}}",
    body: "{{docType}} {{number}} for {{total}} is waiting in Received. Nothing is added to your books until you accept it.",
    emailTemplate: "document_received",
    defaults: { inApp: true, email: true, audience: "ACCESS", userCanMute: true },
  },
  {
    key: "share.accepted",
    group: "Sharing",
    label: "Your document was accepted",
    description: "The business you sent a document or payment to added it to their books (or confirmed the payment).",
    who: "Members who can see that kind of document",
    vars: { ...share, action: { help: "accepted / confirmed", sample: "accepted" } },
    title: "{{fromCompany}} {{action}} your {{docType}} {{number}}",
    body: "{{fromCompany}} {{action}} {{docType}} {{number}} for {{total}}.",
    emailTemplate: "share_status",
    defaults: { inApp: true, email: false, audience: "ACCESS", userCanMute: true },
  },
  {
    key: "share.rejected",
    group: "Sharing",
    label: "Your document was rejected",
    description: "The business you sent a document or payment to rejected it.",
    who: "Members who can see that kind of document",
    vars: { ...share, action: { help: "rejected", sample: "rejected" }, reason: { help: "Their reason (may be empty)", sample: "Rate doesn't match the PO" } },
    title: "{{fromCompany}} rejected your {{docType}} {{number}}",
    body: "{{fromCompany}} rejected {{docType}} {{number}} for {{total}}.{{#if reason}} Reason: {{reason}}{{/if}}",
    emailTemplate: "share_status",
    defaults: { inApp: true, email: true, audience: "ACCESS", userCanMute: true },
  },
  {
    key: "share.withdrawn",
    group: "Sharing",
    label: "A received document was withdrawn",
    description: "The sender cancelled a document or payment that was waiting in this company's Received inbox.",
    who: "Members who can see that kind of document in Received",
    vars: { ...share, action: { help: "withdrew", sample: "withdrew" } },
    title: "{{fromCompany}} withdrew {{docType}} {{number}}",
    body: "{{fromCompany}} cancelled {{docType}} {{number}} for {{total}}. It can no longer be added to your books.",
    emailTemplate: "share_status",
    defaults: { inApp: true, email: false, audience: "ACCESS", userCanMute: true },
  },
  {
    key: "reminder.overdue",
    group: "Reminders",
    label: "Invoices became overdue",
    description: "Daily: invoices that passed their due date yesterday and still have a balance.",
    who: "Members who can see payments",
    vars: {
      count: { help: "Number of invoices", sample: "3" },
      amount: { help: "Total balance", sample: "₹42,000.00" },
      list: { help: "Invoice numbers and parties", sample: "INV/26-27/0040 (Blue Ocean), INV/26-27/0041 (Sharma Traders)" },
    },
    title: "{{count}} invoice(s) became overdue: {{amount}}",
    body: "{{list}}",
    emailTemplate: "overdue_digest",
    defaults: { inApp: true, email: true, audience: "ACCESS", userCanMute: true },
  },
  {
    key: "reminder.gst_due",
    group: "Reminders",
    label: "GST return due",
    description: "GSTR-1 (due the 11th) and GSTR-3B (due the 20th): three days before, and on the day.",
    who: "Members who can see reports",
    vars: {
      returnName: { help: "GSTR-1 or GSTR-3B", sample: "GSTR-1" },
      period: { help: "Return period", sample: "November 2026" },
      dueDate: { help: "Due date", sample: "11 Dec 2026" },
      when: { help: "\"today\" or \"in 3 days\"", sample: "in 3 days" },
    },
    title: "{{returnName}} for {{period}} is due {{when}}",
    body: "File {{returnName}} for {{period}} by {{dueDate}}. Your return data is ready in Reports.",
    emailTemplate: "gst_due",
    defaults: { inApp: true, email: true, audience: "ACCESS", userCanMute: true },
  },
  {
    key: "plan.expiring",
    group: "Billing",
    label: "Plan ending soon",
    description: "The Business plan or free trial ends in 7 days, tomorrow, or today.",
    who: "Members who manage company settings (owners)",
    vars: {
      planName: { help: "Business / Business trial / Enterprise", sample: "Business" },
      endDate: { help: "End date", sample: "31 Dec 2026" },
      when: { help: "in 7 days, tomorrow or today", sample: "in 7 days" },
    },
    title: "Your {{planName}} plan ends {{when}}",
    body: "It ends on {{endDate}}. Renew to keep unlimited invoices and your plugins.",
    emailTemplate: "plan_expiring",
    defaults: { inApp: true, email: true, audience: "ACCESS", userCanMute: false },
  },
  {
    key: "billing.confirmed",
    group: "Billing",
    label: "Payment confirmed",
    description: "We confirmed the company's payment: the Business plan was renewed or a shop plugin was added.",
    who: "Members who manage company settings (owners)",
    vars: {
      item: { help: "What was bought", sample: "Business plan (yearly)" },
      amount: { help: "Amount (before GST)", sample: "₹984" },
      detail: { help: "Result", sample: "Your Business plan is active until 1 Dec 2027." },
    },
    title: "Payment confirmed: {{item}}",
    body: "{{detail}}",
    emailTemplate: "billing_decision",
    defaults: { inApp: true, email: true, audience: "ACCESS", userCanMute: false },
  },
  {
    key: "billing.rejected",
    group: "Billing",
    label: "Payment not confirmed",
    description: "We couldn't confirm a payment the company reported.",
    who: "Members who manage company settings (owners)",
    vars: {
      item: { help: "What was requested", sample: "Business plan (yearly)" },
      amount: { help: "Amount (before GST)", sample: "₹984" },
      detail: { help: "Our reason", sample: "We couldn't find a payment with that reference." },
    },
    title: "Payment not confirmed: {{item}}",
    body: "{{detail}}",
    emailTemplate: "billing_decision",
    defaults: { inApp: true, email: true, audience: "ACCESS", userCanMute: false },
  },
  {
    key: "billing.request",
    group: "Platform",
    label: "New payment to confirm (admins)",
    description: "A company paid for the Business plan or a shop plugin and is waiting for confirmation. Goes to platform admins who manage subscriptions.",
    who: "Platform admins who manage subscriptions",
    vars: {
      companyName: { help: "Company", sample: "Sharma Traders" },
      item: { help: "What they asked for", sample: "Business plan (yearly)" },
      amount: { help: "Amount (before GST)", sample: "₹984" },
      reference: { help: "Payment reference they entered", sample: "UTR 4123 5567 8890" },
    },
    title: "{{companyName}} paid for {{item}}",
    body: "{{amount}}, reference {{reference}}. Check your account and confirm it in Admin → Subscriptions.",
    emailTemplate: "billing_request",
    defaults: { inApp: true, email: true, audience: "ACCESS", userCanMute: false },
  },
  {
    key: "announcement",
    group: "Platform",
    label: "Announcements",
    description: "Messages a platform admin sends from Admin → Notifications. Audience and channels are chosen per message.",
    who: "Chosen per announcement",
    vars: { title: { help: "Announcement title", sample: "Scheduled maintenance" }, message: { help: "Message", sample: "MyGSTBook will be unavailable on Sunday 2–3 AM." } },
    title: "{{title}}",
    body: "{{message}}",
    emailTemplate: "announcement",
    defaults: { inApp: true, email: true, audience: "ACCESS", userCanMute: false },
    perMessage: true,
  },
];

export const NOTIFICATION_TYPE_KEYS = NOTIFICATION_TYPES.map((t) => t.key);
export const notificationTypeDef = (key: string) => NOTIFICATION_TYPES.find((t) => t.key === key) ?? null;

export interface SettingRow {
  type: string;
  inApp: boolean;
  email: boolean;
  audience: string;
  userCanMute: boolean;
  titleOverride: string | null;
  bodyOverride: string | null;
}

export interface EffectiveSetting {
  def: NotificationTypeDef;
  inApp: boolean;
  email: boolean;
  audience: Audience;
  userCanMute: boolean;
  title: string;
  body: string;
  edited: boolean;
}

export interface GlobalSwitches {
  inApp: boolean;
  email: boolean;
}
export const DEFAULT_GLOBAL: GlobalSwitches = { inApp: true, email: true };

/** The super admin's row over the defaults; the global switches turn a channel off everywhere. */
export function effectiveSetting(def: NotificationTypeDef, row: SettingRow | null | undefined, global: GlobalSwitches = DEFAULT_GLOBAL): EffectiveSetting {
  const base = row ?? { ...def.defaults, titleOverride: null, bodyOverride: null };
  return {
    def,
    inApp: global.inApp && base.inApp,
    email: global.email && base.email,
    audience: base.audience === "OWNERS" ? "OWNERS" : "ACCESS",
    userCanMute: base.userCanMute,
    title: base.titleOverride || def.title,
    body: base.bodyOverride || def.body,
    edited: !!row,
  };
}

export interface Pref {
  inApp: boolean;
  email: boolean;
}

/**
 * The channels one user gets: the type's setting, narrowed by the user's own choice only when the
 * super admin lets users turn it off.
 */
export function channelsFor(setting: Pick<EffectiveSetting, "inApp" | "email" | "userCanMute">, pref: Pref | null | undefined): Pref {
  if (!setting.userCanMute || !pref) return { inApp: setting.inApp, email: setting.email };
  return { inApp: setting.inApp && pref.inApp, email: setting.email && pref.email };
}

/** Plain-text in-app text (no HTML escaping: React escapes it). */
export function renderText(text: string, vars: Record<string, string | null | undefined>) {
  const val = (k: string) => vars[k] ?? "";
  const withIfs = text.replace(/\{\{#if\s+([\w]+)\s*\}\}([\s\S]*?)\{\{\/if\}\}/g, (_m, k: string, inner: string) => (val(k).trim() ? inner : ""));
  return withIfs.replace(/\{\{\s*([\w]+)\s*\}\}/g, (_m, k: string) => val(k)).replace(/\s+/g, " ").trim();
}

/* ---------- Reminder dates (pure, in IST calendar dates "YYYY-MM-DD") ---------- */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export interface GstDue {
  returnName: "GSTR-1" | "GSTR-3B";
  period: string;
  dueDate: string;
  when: string;
}

/** GST returns that need a reminder on this date: 3 days before the due date and on the day. */
export function gstDueReminders(today: string): GstDue[] {
  const [y, m, d] = today.split("-").map(Number);
  const prev = m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 };
  const out: GstDue[] = [];
  for (const [name, day] of [["GSTR-1", 11], ["GSTR-3B", 20]] as const) {
    const when = d === day ? "today" : d === day - 3 ? "in 3 days" : null;
    if (when) out.push({ returnName: name, period: `${MONTHS[prev.m - 1]} ${prev.y}`, dueDate: `${day} ${SHORT[m - 1]} ${y}`, when });
  }
  return out;
}

/** The day before a "YYYY-MM-DD" date. */
export function dayBefore(date: string) {
  const t = new Date(`${date}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString().slice(0, 10);
}
