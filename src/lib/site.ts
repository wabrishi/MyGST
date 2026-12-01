/**
 * The public website's content in one place: brand, navigation, pricing plans and FAQ.
 * Edit prices and plan features here. Pure module (safe in client components).
 */

import { FREE_INVOICES_PER_MONTH, PLAN_PRICES, TRIAL_DAYS } from "./plans";

export const BRAND = "MyGSTBook";
export const TAGLINE = "GST billing & accounting for Indian businesses";

export const SITE_NAV = [
  { href: "/features", label: "Features" },
  { href: "/pricing", label: "Pricing" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
] as const;

// ───────────────────────── Pricing ─────────────────────────

export type BillingCycle = "monthly" | "yearly";

export interface Plan {
  id: "starter" | "business" | "enterprise";
  name: string;
  tagline: string;
  /** Rupees per month, billed monthly; null = "Contact us". */
  monthly: number | null;
  /** Rupees billed for a year (null = same as 12 × monthly). */
  yearly: number | null;
  highlight?: boolean;
  cta: { label: string; href: string };
  features: string[];
}

export const PLANS: Plan[] = [
  {
    id: "starter",
    name: "Free",
    tagline: "For freelancers and small businesses billing a few customers a month.",
    monthly: 0,
    yearly: 0,
    cta: { label: "Start free", href: "/signup" },
    features: [
      `${FREE_INVOICES_PER_MONTH} invoices a month`,
      "Quotations, credit & debit notes, purchases and payments",
      "GSTR-1 and GSTR-3B exports",
      "Your team with roles and permissions",
      "Send and receive documents with businesses on MyGSTBook",
      "Data export any time",
    ],
  },
  {
    id: "business",
    name: "Business",
    tagline: "For growing businesses that bill every day.",
    monthly: PLAN_PRICES.MONTHLY,
    yearly: PLAN_PRICES.YEARLY,
    highlight: true,
    cta: { label: `Try free for ${TRIAL_DAYS} days`, href: "/signup" },
    features: ["Everything in Free", "Unlimited invoices", "Plugin shop: add features with a one-time payment", "Automatic Google Drive backups", "Email support"],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    tagline: "For groups, CAs and businesses with custom needs.",
    monthly: null,
    yearly: null,
    cta: { label: "Talk to us", href: "/contact?topic=sales" },
    features: ["Everything in Business", "Several companies", "Custom plugins and integrations", "Priority support and onboarding", "Data migration help"],
  },
];

/** Price shown for a plan: per month, and the total billed for the cycle. null = "Contact us". */
export function planPrice(plan: Pick<Plan, "monthly" | "yearly">, cycle: BillingCycle) {
  if (plan.monthly === null) return null;
  if (cycle === "monthly") return { perMonth: plan.monthly, billed: plan.monthly };
  const billed = plan.yearly ?? plan.monthly * 12;
  return { perMonth: Math.round(billed / 12), billed };
}

/** "Save 17%" for yearly Business billing. */
export const yearlySaving = () => Math.round((1 - PLAN_PRICES.YEARLY / (PLAN_PRICES.MONTHLY * 12)) * 100);

export const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** Rows of the comparison table: [feature, starter, business, enterprise]; true/false or text. */
export const COMPARISON: Array<{ group: string; rows: Array<[string, boolean | string, boolean | string, boolean | string]> }> = [
  {
    group: "Billing",
    rows: [
      ["Invoices", `${FREE_INVOICES_PER_MONTH} a month`, "Unlimited", "Unlimited"],
      ["GST invoices (CGST/SGST or IGST)", true, true, true],
      ["Quotations, credit and debit notes", true, true, true],
      ["Gap-free numbering per financial year", true, true, true],
      ["PDF and email invoices", true, true, true],
      ["Payments, receipts and ageing", true, true, true],
    ],
  },
  {
    group: "Purchases & GST",
    rows: [
      ["GSTR-1 and GSTR-3B exports", true, true, true],
      ["Purchase invoices with ITC", true, true, true],
      ["Purchase orders with partial billing", true, true, true],
      ["Ledger, sales and purchase registers", true, true, true],
    ],
  },
  {
    group: "Team & network",
    rows: [
      ["Companies", "1", "1", "Several"],
      ["Users with custom roles", true, true, true],
      ["Send and receive documents with businesses on MyGSTBook", true, true, true],
      ["Financial-year lock", true, true, true],
    ],
  },
  {
    group: "Data & extensions",
    rows: [
      ["Data export", true, true, true],
      ["Automatic Google Drive backups", true, true, true],
      ["Plugin shop (one-time purchase per plugin)", "Browse only", true, true],
      ["Custom plugins built for you", false, false, true],
      ["Support", "Help docs", "Email", "Priority"],
    ],
  },
];

export const FAQ: Array<{ q: string; a: string }> = [
  { q: "Is MyGSTBook made for Indian GST?", a: "Yes. It picks CGST + SGST/UTGST or IGST from the place of supply, numbers invoices without gaps per financial year, and exports GSTR-1 and GSTR-3B data in the GST offline-tool format." },
  { q: "Can I try it for free?", a: `Yes. Every new company gets ${TRIAL_DAYS} days of Business free, then continues on the Free plan (${FREE_INVOICES_PER_MONTH} invoices a month) unless you upgrade. No card is needed.` },
  { q: "Can my accountant and staff use it?", a: "Invite them by email. Give each person a role such as Owner, Accountant or Staff, or build your own roles with exactly the permissions they need." },
  { q: "Is my data safe?", a: "Each company's data is kept separate, access is controlled by roles, closed financial years can't be changed, and backups can go to your own Google Drive twice a day. You can export everything at any time." },
  { q: "Does it work on my phone?", a: "Yes. MyGSTBook runs in the browser on phones, tablets and computers. There's nothing to install." },
  { q: "Can MyGSTBook be extended?", a: "Yes. Apps (plugins) add features such as Lead Manager, and developers can build their own with the plugin SDK, data tables and API." },
];

export const CONTACT_TOPICS = [
  { value: "sales", label: "Sales and pricing" },
  { value: "support", label: "Help with my account" },
  { value: "partnership", label: "Partnership" },
  { value: "other", label: "Something else" },
] as const;
