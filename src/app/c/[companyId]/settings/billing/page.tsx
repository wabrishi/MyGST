import Link from "next/link";
import { Alert, Badge, Card, CardHeader, Table, Td, Th } from "@/components/ui";
import { companyPlan, fmtDate, getPaymentDetails, invoicesThisMonth, itemLabel } from "@/lib/billing";
import { db } from "@/lib/db";
import { daysLeft, FREE_INVOICES_PER_MONTH, GST_RATE, PLAN_LABEL, PLAN_PRICES, rupees } from "@/lib/plans";
import { requireCompanyPage } from "@/lib/tenant";
import { CancelRequestButton, UpgradePanel } from "./pay-box";

export const metadata = { title: "Plan & billing" };

const STATUS = {
  REQUESTED: { label: "Waiting for confirmation", color: "amber" },
  CONFIRMED: { label: "Confirmed", color: "green" },
  REJECTED: { label: "Not confirmed", color: "red" },
  CANCELLED: { label: "Cancelled", color: "gray" },
} as const;

/** The company's plan, invoices used on Free, paying for Business, and payment history. */
export default async function BillingPage({ params }: PageProps<"/c/[companyId]/settings/billing">) {
  const { companyId } = await params;
  const ctx = await requireCompanyPage(companyId, "company.settings");
  const [plan, used, pay, requests, owned] = await Promise.all([
    companyPlan(ctx.companyId),
    invoicesThisMonth(ctx.companyId),
    getPaymentDetails(),
    db.billingRequest.findMany({ where: { companyId: ctx.companyId }, orderBy: { createdAt: "desc" }, take: 30 }),
    db.companyPlugin.findMany({ where: { companyId: ctx.companyId, purchasedAt: { not: null } }, include: { plugin: { select: { name: true } } } }),
  ]);
  const pluginNames = new Map((await db.plugin.findMany({ where: { id: { in: requests.map((r) => r.pluginId).filter((x): x is string => !!x) } }, select: { id: true, name: true } })).map((p) => [p.id, p.name]));
  const e = plan.effective;
  const pendingPlan = requests.find((r) => r.kind === "PLAN" && r.status === "REQUESTED");
  const left = e.endsAt ? daysLeft(e.endsAt) : null;

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardHeader title="Your plan" />
        <div className="flex flex-wrap items-start justify-between gap-4 px-5 pb-5">
          <div>
            <div className="flex items-center gap-2 text-2xl font-semibold">
              {PLAN_LABEL[e.kind]}
              {e.kind === "TRIAL" && <Badge color="blue">Free trial</Badge>}
            </div>
            <p className="mt-1 text-sm text-muted">
              {e.kind === "FREE" && `${FREE_INVOICES_PER_MONTH} invoices a month. Everything else is included.`}
              {e.kind === "TRIAL" && e.endsAt && `All Business features until ${fmtDate(e.endsAt)} (${left === 0 ? "ends today" : `${left} day${left === 1 ? "" : "s"} left`}). Then the Free plan, unless you upgrade.`}
              {e.kind === "BUSINESS" && e.endsAt && `Unlimited invoices and the Plugin shop. ${plan.planCycle === "YEARLY" ? "Yearly" : "Monthly"}, paid until ${fmtDate(e.endsAt)}.`}
              {e.kind === "ENTERPRISE" && `Custom plan${e.endsAt ? ` until ${fmtDate(e.endsAt)}` : ""}. Contact us for changes.`}
            </p>
          </div>
          {!e.unlimited && (
            <div className="min-w-56">
              <div className="mb-1 flex justify-between text-xs text-muted">
                <span>Invoices this month</span>
                <span>
                  {used} of {FREE_INVOICES_PER_MONTH}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-subtle">
                <div className={`h-full ${used >= FREE_INVOICES_PER_MONTH ? "bg-red-600" : used >= FREE_INVOICES_PER_MONTH * 0.8 ? "bg-amber-500" : "bg-primary"}`} style={{ width: `${Math.min(100, (used / FREE_INVOICES_PER_MONTH) * 100)}%` }} />
              </div>
            </div>
          )}
        </div>
      </Card>

      {e.kind !== "ENTERPRISE" && (
        <Card>
          <CardHeader
            title={e.kind === "BUSINESS" ? "Renew Business" : "Upgrade to Business"}
            description={`Unlimited invoices and plugins from the Plugin shop. Pay ${e.kind === "BUSINESS" ? "now and the new period is added to your current one" : "and we'll switch you over once we confirm the payment"}.`}
          />
          <div className="px-5 pb-5">
            {pendingPlan ? (
              <Alert kind="info">
                Your payment of {rupees(pendingPlan.amount)} + GST (reference {pendingPlan.reference}) is waiting for confirmation. We usually confirm within a working day.
              </Alert>
            ) : (
              <UpgradePanel companyId={ctx.companyId} pay={pay} prices={PLAN_PRICES} gstRate={GST_RATE} renewing={e.kind === "BUSINESS"} />
            )}
          </div>
        </Card>
      )}

      <Card>
        <CardHeader title="Plugins you own" description="Bought once, yours for life. They pause if your Business plan lapses and come back when you renew." actions={<Link href={`/c/${ctx.companyId}/settings/shop`} className="text-sm text-primary hover:underline">Plugin shop →</Link>} />
        {owned.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-muted">None yet.</p>
        ) : (
          <ul className="divide-y divide-border border-t border-border">
            {owned.map((o) => (
              <li key={o.id} className="flex items-center justify-between px-5 py-3 text-sm">
                <span className="font-medium">{o.plugin.name}</span>
                <span className="flex items-center gap-2 text-xs text-muted">
                  {o.planLapsed && <Badge color="amber">Paused: plan expired</Badge>}
                  Bought {fmtDate(o.purchasedAt!)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader title="Payments" />
        {requests.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-muted">No payments yet.</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th>For</Th>
                <Th className="text-right">Amount</Th>
                <Th>Reference</Th>
                <Th>Status</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r.id}>
                  <Td className="whitespace-nowrap text-sm">{fmtDate(r.createdAt)}</Td>
                  <Td className="text-sm">{itemLabel({ kind: r.kind, cycle: r.cycle, pluginName: r.pluginId ? pluginNames.get(r.pluginId) : null })}</Td>
                  <Td className="text-right text-sm tabular-nums">{rupees(r.amount)} + GST</Td>
                  <Td className="font-mono text-xs">{r.reference}</Td>
                  <Td>
                    <Badge color={STATUS[r.status].color}>{STATUS[r.status].label}</Badge>
                    {r.status === "REJECTED" && r.adminNote && <div className="mt-1 max-w-56 text-xs text-muted">{r.adminNote}</div>}
                    {r.status === "CONFIRMED" && r.periodEndsAt && <div className="mt-1 text-xs text-muted">Until {fmtDate(r.periodEndsAt)}</div>}
                  </Td>
                  <Td className="text-right">{r.status === "REQUESTED" && <CancelRequestButton companyId={ctx.companyId} id={r.id} />}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
