import { Puzzle } from "lucide-react";
import Link from "next/link";
import { Alert, Badge, ButtonLink, Card, Empty } from "@/components/ui";
import { companyPlan, getPaymentDetails } from "@/lib/billing";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { GST_RATE, rupees, withGst } from "@/lib/plans";
import { manifestOf } from "@/lib/plugins/runner";
import { requireCompanyPage } from "@/lib/tenant";
import { BuyPlugin } from "./shop-client";

export const metadata = { title: "Plugin shop" };

/**
 * Plugins sold for a one-time price. Everyone can look; only paid Business (or Enterprise) companies can
 * buy. Buying = paying us directly and sending the reference; a platform admin confirms.
 */
export default async function PluginShopPage({ params }: PageProps<"/c/[companyId]/settings/shop">) {
  const { companyId } = await params;
  const ctx = await requireCompanyPage(companyId, "settings.plugins");
  const [plan, plugins, owned, pending, pay] = await Promise.all([
    companyPlan(ctx.companyId),
    db.plugin.findMany({ where: { status: "INSTALLED", price: { not: null } }, omit: { bundle: true }, orderBy: { name: "asc" } }),
    db.companyPlugin.findMany({ where: { companyId: ctx.companyId, purchasedAt: { not: null } }, select: { pluginId: true, planLapsed: true } }),
    db.billingRequest.findMany({ where: { companyId: ctx.companyId, kind: "PLUGIN", status: "REQUESTED" }, select: { id: true, pluginId: true, reference: true } }),
    getPaymentDetails(),
  ]);
  const paid = plan.effective.paid;
  const canUpgrade = can(ctx, "company.settings");

  return (
    <div className="flex flex-col gap-5">
      {!paid && (
        <Alert kind="info">
          Plugins are sold to <b>Business plan</b> customers: buy once, use for life.{" "}
          {plan.effective.kind === "TRIAL" ? "Your free trial doesn't include buying plugins. " : ""}
          {canUpgrade ? (
            <Link href={`/c/${ctx.companyId}/settings/billing`} className="font-medium underline">
              Upgrade to Business first →
            </Link>
          ) : (
            "Ask your company owner to upgrade to Business first."
          )}
        </Alert>
      )}
      {plugins.length === 0 ? (
        <Card>
          <Empty icon={Puzzle} title="Nothing in the shop yet">
            New plugins will appear here.
          </Empty>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {plugins.map((p) => {
            const m = manifestOf(p);
            const mine = owned.find((o) => o.pluginId === p.id);
            const waiting = pending.find((r) => r.pluginId === p.id);
            return (
              <Card key={p.id} className="flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Puzzle size={18} />
                    </span>
                    <div>
                      <div className="font-semibold">{p.name}</div>
                      {m?.author && <div className="text-xs text-muted">by {m.author}</div>}
                    </div>
                  </div>
                  {mine ? (
                    <Badge color={mine.planLapsed ? "amber" : "green"}>{mine.planLapsed ? "Owned · paused" : "Owned"}</Badge>
                  ) : (
                    <div className="text-right">
                      <div className="text-lg font-semibold">{rupees(p.price!)}</div>
                      <div className="text-[11px] text-muted">one-time + GST</div>
                    </div>
                  )}
                </div>
                <p className="mt-3 flex-1 whitespace-pre-line text-sm text-muted">{p.shopBlurb || m?.description || "No description."}</p>
                <div className="mt-4">
                  {mine ? (
                    <ButtonLink href={`/c/${ctx.companyId}/settings/plugins#plugin-${p.id}`} variant="secondary" size="sm">
                      {mine.planLapsed ? "Renew your plan to use it" : "Set it up"}
                    </ButtonLink>
                  ) : waiting ? (
                    <Alert kind="info">Payment sent (reference {waiting.reference}). Waiting for confirmation.</Alert>
                  ) : (
                    <BuyPlugin
                      companyId={ctx.companyId}
                      pluginId={p.id}
                      name={p.name}
                      total={withGst(p.price!)}
                      gstRate={GST_RATE}
                      pay={pay}
                      disabled={!paid}
                    />
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
