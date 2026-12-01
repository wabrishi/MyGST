import Link from "next/link";
import { Badge, Card, CardHeader, FilterPills, PageHeader, Table, Td, Th } from "@/components/ui";
import { SearchBox } from "@/components/search-box";
import type { Prisma } from "@/generated/prisma/client";
import { requireAdmin } from "@/lib/admin";
import { fmtDate, getPaymentDetails, itemLabel } from "@/lib/billing";
import { db } from "@/lib/db";
import { effectivePlan, PLAN_LABEL, rupees, type EffectivePlanKind } from "@/lib/plans";
import { DecideRequest, PaymentDetailsForm, PlanEditor } from "./subscriptions-client";

export const metadata = { title: "Subscriptions" };

const TABS = [
  ["", "Payments to confirm"],
  ["companies", "Companies"],
  ["history", "History"],
  ["payment", "Payment details"],
] as const;

const PLAN_COLOR: Record<EffectivePlanKind, "gray" | "blue" | "green" | "amber"> = { FREE: "gray", TRIAL: "blue", BUSINESS: "green", ENTERPRISE: "amber" };

/** Admin → Subscriptions: confirm payments customers report, manage each company's plan, payment details. */
export default async function AdminSubscriptionsPage({ searchParams }: PageProps<"/admin/subscriptions">) {
  await requireAdmin("subscriptions.manage");
  const sp = await searchParams;
  const tab = TABS.some(([v]) => v === sp.tab) ? (sp.tab as string) : "";
  const pending = await db.billingRequest.count({ where: { status: "REQUESTED" } });

  return (
    <>
      <PageHeader title="Subscriptions" subtitle="Customers pay you directly (UPI or bank) and send the reference. Check your account, then confirm: the plan or plugin turns on at once." />
      <div className="mb-4">
        <FilterPills
          active={tab}
          items={TABS.map(([v, l]) => ({ value: v, label: v === "" && pending ? `${l} (${pending})` : l, href: v ? `/admin/subscriptions?tab=${v}` : "/admin/subscriptions" }))}
        />
      </div>
      {tab === "" && <RequestsTab status="REQUESTED" />}
      {tab === "history" && <RequestsTab status="DONE" />}
      {tab === "companies" && <CompaniesTab sp={sp} />}
      {tab === "payment" && <PaymentTab />}
    </>
  );
}

async function RequestsTab({ status }: { status: "REQUESTED" | "DONE" }) {
  const rows = await db.billingRequest.findMany({
    where: status === "REQUESTED" ? { status: "REQUESTED" } : { status: { not: "REQUESTED" } },
    orderBy: { createdAt: status === "REQUESTED" ? "asc" : "desc" },
    take: 200,
    include: { company: { select: { id: true, legalName: true, tradeName: true, gstin: true, plan: true, planEndsAt: true, trialEndsAt: true } } },
  });
  const plugins = new Map((await db.plugin.findMany({ select: { id: true, name: true } })).map((p) => [p.id, p.name]));
  const users = new Map((await db.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.requestedBy))] } }, select: { id: true, email: true } })).map((u) => [u.id, u.email]));

  if (!rows.length) {
    return (
      <Card>
        <p className="p-6 text-center text-sm text-muted">{status === "REQUESTED" ? "Nothing to confirm right now." : "No confirmed or rejected payments yet."}</p>
      </Card>
    );
  }
  return (
    <Card>
      <Table>
        <thead>
          <tr>
            <Th>Date</Th>
            <Th>Company</Th>
            <Th>For</Th>
            <Th className="text-right">Amount</Th>
            <Th>Reference</Th>
            <Th>{status === "REQUESTED" ? "" : "Result"}</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const plan = effectivePlan(r.company);
            return (
              <tr key={r.id} className="align-top">
                <Td className="whitespace-nowrap text-sm">{fmtDate(r.createdAt)}</Td>
                <Td>
                  <Link href={`/admin/companies/${r.company.id}`} className="font-medium hover:text-primary">
                    {r.company.tradeName || r.company.legalName}
                  </Link>
                  <div className="font-mono text-xs text-muted">{r.company.gstin || "Unregistered"}</div>
                  <div className="mt-1 text-xs text-muted">
                    Now: {PLAN_LABEL[plan.kind]}
                    {plan.endsAt ? ` until ${fmtDate(plan.endsAt)}` : ""} · by {users.get(r.requestedBy) ?? "—"}
                  </div>
                </Td>
                <Td className="text-sm">{itemLabel({ kind: r.kind, cycle: r.cycle, pluginName: r.pluginId ? plugins.get(r.pluginId) : null })}</Td>
                <Td className="whitespace-nowrap text-right text-sm tabular-nums">
                  {rupees(r.amount)}
                  <div className="text-xs text-muted">+ GST = {rupees(Math.round(r.amount * 118) / 100)}</div>
                </Td>
                <Td className="max-w-56">
                  <div className="break-all font-mono text-xs">{r.reference}</div>
                  {r.customerNote && <div className="mt-1 text-xs text-muted">{r.customerNote}</div>}
                </Td>
                <Td className="min-w-56">
                  {r.status === "REQUESTED" ? (
                    <DecideRequest id={r.id} />
                  ) : (
                    <div className="text-sm">
                      <Badge color={r.status === "CONFIRMED" ? "green" : r.status === "REJECTED" ? "red" : "gray"}>{r.status === "CONFIRMED" ? "Confirmed" : r.status === "REJECTED" ? "Rejected" : "Cancelled by customer"}</Badge>
                      {r.decidedBy && <div className="mt-1 text-xs text-muted">{r.decidedBy}{r.decidedAt ? `, ${fmtDate(r.decidedAt)}` : ""}</div>}
                      {r.periodEndsAt && <div className="text-xs text-muted">Plan until {fmtDate(r.periodEndsAt)}</div>}
                      {r.adminNote && <div className="text-xs text-muted">{r.adminNote}</div>}
                    </div>
                  )}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </Card>
  );
}

async function CompaniesTab({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const filter = typeof sp.plan === "string" ? sp.plan : "";
  const now = new Date();
  const week = new Date(now.getTime() + 7 * 864e5);
  const where: Prisma.CompanyWhereInput = {
    ...(q && { OR: [{ legalName: { contains: q } }, { tradeName: { contains: q } }, { gstin: { contains: q } }] }),
    ...(filter === "BUSINESS" && { plan: "BUSINESS", planEndsAt: { gt: now } }),
    ...(filter === "ENTERPRISE" && { plan: "ENTERPRISE" }),
    ...(filter === "TRIAL" && { trialEndsAt: { gt: now }, NOT: { plan: "ENTERPRISE" }, OR: [{ planEndsAt: null }, { planEndsAt: { lte: now } }] }),
    ...(filter === "ENDING" && { OR: [{ planEndsAt: { gt: now, lte: week } }, { trialEndsAt: { gt: now, lte: week } }] }),
  };
  const [companies, shopPlugins] = await Promise.all([
    db.company.findMany({
      where,
      orderBy: { legalName: "asc" },
      take: 100,
      select: { id: true, legalName: true, tradeName: true, gstin: true, plan: true, planCycle: true, planEndsAt: true, trialEndsAt: true, plugins: { where: { purchasedAt: { not: null } }, select: { pluginId: true, planLapsed: true } } },
    }),
    db.plugin.findMany({ where: { status: "INSTALLED" }, select: { id: true, name: true, price: true }, orderBy: { name: "asc" } }),
  ]);
  const pluginName = new Map(shopPlugins.map((p) => [p.id, p.name]));
  const base = (over: Record<string, string>) => {
    const p = new URLSearchParams({ tab: "companies", ...(q && { q }), ...(filter && { plan: filter }), ...over });
    for (const [k, v] of [...p]) if (!v) p.delete(k);
    return `/admin/subscriptions?${p}`;
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <FilterPills
          active={filter}
          items={[
            { value: "", label: "All", href: base({ plan: "" }) },
            { value: "TRIAL", label: "On trial", href: base({ plan: "TRIAL" }) },
            { value: "BUSINESS", label: "Business", href: base({ plan: "BUSINESS" }) },
            { value: "ENTERPRISE", label: "Enterprise", href: base({ plan: "ENTERPRISE" }) },
            { value: "ENDING", label: "Ending in 7 days", href: base({ plan: "ENDING" }) },
          ]}
        />
        <div className="ml-auto">
          <SearchBox placeholder="Search companies" />
        </div>
      </div>
      <Card>
        <Table>
          <thead>
            <tr>
              <Th>Company</Th>
              <Th>Plan</Th>
              <Th>Plugins owned</Th>
              <Th className="text-right">Change</Th>
            </tr>
          </thead>
          <tbody>
            {companies.map((c) => {
              const e = effectivePlan(c, now);
              return (
                <tr key={c.id} className="align-top">
                  <Td>
                    <Link href={`/admin/companies/${c.id}`} className="font-medium hover:text-primary">
                      {c.tradeName || c.legalName}
                    </Link>
                    <div className="font-mono text-xs text-muted">{c.gstin || "Unregistered"}</div>
                  </Td>
                  <Td>
                    <Badge color={PLAN_COLOR[e.kind]}>{PLAN_LABEL[e.kind]}</Badge>
                    <div className="mt-1 text-xs text-muted">
                      {e.endsAt ? `until ${fmtDate(e.endsAt)}` : e.kind === "FREE" ? "50 invoices / month" : "no end date"}
                      {e.kind === "BUSINESS" && c.planCycle ? ` · ${c.planCycle.toLowerCase()}` : ""}
                    </div>
                  </Td>
                  <Td className="text-sm">
                    {c.plugins.length
                      ? c.plugins.map((p) => (
                          <div key={p.pluginId}>
                            {pluginName.get(p.pluginId) ?? p.pluginId}
                            {p.planLapsed && <span className="text-xs text-amber-600"> (paused)</span>}
                          </div>
                        ))
                      : <span className="text-muted">—</span>}
                  </Td>
                  <Td className="text-right">
                    <PlanEditor
                      companyId={c.id}
                      plan={c.plan}
                      planEndsAt={c.planEndsAt ? istDay(c.planEndsAt) : ""}
                      trialEndsAt={c.trialEndsAt ? istDay(c.trialEndsAt) : ""}
                      plugins={shopPlugins.filter((p) => !c.plugins.some((o) => o.pluginId === p.id)).map((p) => ({ id: p.id, name: p.name }))}
                    />
                  </Td>
                </tr>
              );
            })}
            {companies.length === 0 && (
              <tr>
                <Td colSpan={4} className="text-center text-muted">
                  No companies found.
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}

async function PaymentTab() {
  const pay = await getPaymentDetails();
  return (
    <Card>
      <CardHeader title="How customers pay you" description="Shown on Plan & billing and in the Plugin shop when a customer pays. Add a UPI ID so phone users get a 'Pay with a UPI app' button." />
      <div className="px-5 pb-5">
        <PaymentDetailsForm initial={pay} />
      </div>
    </Card>
  );
}

const istDay = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
