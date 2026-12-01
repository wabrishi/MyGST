import { Check, Minus } from "lucide-react";
import { FREE_INVOICES_PER_MONTH, PLAN_PRICES, TRIAL_DAYS } from "@/lib/plans";
import { COMPARISON, PLANS } from "@/lib/site";
import { Container, CtaBand, Faq, PageHero, SectionHeading } from "../ui";
import { PricingCards } from "./pricing-toggle";

export const metadata = {
  title: "Pricing",
  description: `GST billing from ₹${Math.round(PLAN_PRICES.YEARLY / 12)} a month: a Free plan with ${FREE_INVOICES_PER_MONTH} invoices a month, Business with unlimited invoices and the Plugin shop, and Enterprise for custom needs.`,
};

const PRICING_FAQ = [
  { q: "Is the Free plan really free?", a: `Yes, with no time limit and no card needed. It includes ${FREE_INVOICES_PER_MONTH} invoices a month and everything else in MyGSTBook. New companies also get ${TRIAL_DAYS} days of Business free.` },
  { q: "Do prices include GST?", a: "No. Prices are shown before GST; 18% GST is added to your bill." },
  { q: "Can I change plans later?", a: "Yes. Move up or down at any time; your data stays exactly where it is." },
  { q: "How does yearly billing work?", a: `Pay ₹${PLAN_PRICES.YEARLY} once a year instead of ₹${PLAN_PRICES.MONTHLY} a month: about ₹${Math.round(PLAN_PRICES.YEARLY / 12)} a month.` },
  { q: "How do I pay?", a: "In Settings → Plan & billing: pay by UPI or bank transfer, enter the payment reference, and we switch your plan on as soon as we confirm it, usually within a working day." },
  { q: "What is the Plugin shop?", a: "Extra features you can add to MyGSTBook, such as a CRM. Business plan customers buy each plugin once and keep it for life; it pauses if the plan lapses and comes back when you renew." },
  { q: "What happens if I don't renew?", a: `Nothing is deleted. Your company moves to the Free plan (${FREE_INVOICES_PER_MONTH} invoices a month) and plugins you bought pause until you renew.` },
  { q: "Do you help us move from another software?", a: "Yes. Enterprise includes help with moving your customers, products and opening balances. Contact us and we'll plan it with you." },
];

function Cell({ v }: { v: boolean | string }) {
  if (v === true) return <Check size={18} className="mx-auto text-success" aria-label="Included" />;
  if (v === false) return <Minus size={18} className="mx-auto text-muted/60" aria-label="Not included" />;
  return <span className="text-sm">{v}</span>;
}

export default function PricingPage() {
  return (
    <>
      <PageHero eyebrow="Pricing" title="Simple pricing that grows with you">
        Start free and upgrade when your team and business grow. No setup fees, cancel any time.
      </PageHero>

      <section className="py-16">
        <Container>
          <PricingCards plans={PLANS} />
          <p className="mt-8 text-center text-xs text-muted">Prices are in Indian rupees and exclude 18% GST.</p>
        </Container>
      </section>

      <section className="border-y border-border/70 bg-surface py-20">
        <Container>
          <SectionHeading eyebrow="Compare" title="Every plan, side by side" />
          <div className="mt-10 overflow-x-auto rounded-2xl border border-border">
            <table className="w-full min-w-[640px] text-left">
              <thead className="bg-surface-2">
                <tr>
                  <th className="px-5 py-4 text-sm font-semibold">Feature</th>
                  {PLANS.map((p) => (
                    <th key={p.id} className={`px-5 py-4 text-center text-sm font-semibold ${p.highlight ? "text-primary" : ""}`}>
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              {COMPARISON.map((g) => (
                <tbody key={g.group}>
                  <tr className="border-t border-border bg-background">
                    <th colSpan={4} className="px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-muted">
                      {g.group}
                    </th>
                  </tr>
                  {g.rows.map(([label, ...values]) => (
                    <tr key={label} className="border-t border-border">
                      <td className="px-5 py-3 text-sm">{label}</td>
                      {values.map((v, i) => (
                        <td key={i} className="px-5 py-3 text-center">
                          <Cell v={v} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        </Container>
      </section>

      <section className="py-20">
        <Container>
          <SectionHeading eyebrow="Questions" title="Pricing questions" />
          <div className="mt-10">
            <Faq items={PRICING_FAQ} />
          </div>
        </Container>
      </section>

      <CtaBand title="Try MyGSTBook free today" />
    </>
  );
}
