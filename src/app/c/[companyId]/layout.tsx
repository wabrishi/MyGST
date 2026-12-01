import { AlertTriangle, Sparkles } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/brand";
import { NotificationBell } from "@/components/notification-bell";
import { Avatar } from "@/components/ui";
import { hasAdminAccess } from "@/lib/admin";
import { companyPlan, fmtDate, invoicesThisMonth } from "@/lib/billing";
import { db } from "@/lib/db";
import { availableFys, getSelectedFy } from "@/lib/fy-context";
import { financialYear, todayIST } from "@/lib/gst/fy";
import { can, roleNames } from "@/lib/permissions";
import { daysLeft, FREE_INVOICES_PER_MONTH } from "@/lib/plans";
import { getNavLayout } from "@/lib/nav-store";
import { latestNotifications, unreadCount } from "@/lib/notify";
import { unreadReceivedCount } from "@/lib/sharing";
import { visibleKinds } from "./received/access";
import { pluginNav } from "@/lib/plugins/ui";
import { requireCompany } from "@/lib/tenant";
import { FySwitcher } from "./fy-switcher";
import { Breadcrumbs, MobileNav, UserMenu } from "./shell-client";
import { AddNewMenu } from "./add-new-menu";
import { SideNav } from "./side-nav";

export default async function CompanyLayout({ children, params }: LayoutProps<"/c/[companyId]">) {
  const { companyId } = await params;
  const ctx = await requireCompany(companyId);
  const [fys, selectedFy, company] = await Promise.all([
    availableFys(ctx.companyId),
    getSelectedFy(ctx.companyId),
    db.company.findUniqueOrThrow({ where: { id: ctx.companyId }, select: { lockedUntil: true } }),
  ]);
  const [apps, navLayout, received, bellUnread, bellItems] = await Promise.all([
    pluginNav(ctx).catch(() => []),
    getNavLayout(),
    unreadReceivedCount(ctx.companyId, visibleKinds(ctx)),
    unreadCount(ctx.user.id, ctx.companyId),
    latestNotifications(ctx.user.id, ctx.companyId),
  ]);
  const badges = { received };
  // Plan banner: the trial or paid plan ends within 7 days, or the Free plan's invoices are running out.
  const plan = await companyPlan(ctx.companyId).catch(() => null);
  const used = plan && !plan.effective.unlimited ? await invoicesThisMonth(ctx.companyId).catch(() => 0) : 0;
  const ending = plan?.effective.endsAt && plan.effective.kind !== "ENTERPRISE" ? daysLeft(plan.effective.endsAt) : null;
  const billingHref = can(ctx, "company.settings") ? `/c/${companyId}/settings/billing` : null;
  const planBanner =
    plan && ending !== null && ending <= 7
      ? `Your ${plan.effective.kind === "TRIAL" ? "free Business trial" : "Business plan"} ends ${ending === 0 ? "today" : ending === 1 ? "tomorrow" : `in ${ending} days`} (${fmtDate(plan.effective.endsAt!)}).`
      : plan && !plan.effective.unlimited && used >= FREE_INVOICES_PER_MONTH * 0.8
        ? used >= FREE_INVOICES_PER_MONTH
          ? `You've used all ${FREE_INVOICES_PER_MONTH} free invoices this month.`
          : `You've used ${used} of ${FREE_INVOICES_PER_MONTH} free invoices this month.`
        : null;
  const lockedUntil = company.lockedUntil?.toISOString().slice(0, 10) ?? null;
  if (!fys.includes(selectedFy)) fys.unshift(selectedFy);
  const notCurrent = selectedFy !== financialYear(todayIST());
  const companyName = ctx.company.tradeName || ctx.company.legalName;
  const home = `/c/${companyId}/dashboard`;
  const perms = [...ctx.permissions];

  const companyCard = (
    <div className="mx-3 mb-5 flex items-center gap-2.5 rounded-xl border border-border bg-surface-2 px-3 py-2.5" title={ctx.company.legalName}>
      <Avatar name={companyName} size={32} />
      <div className="min-w-0">
        <div className="truncate text-[13px] font-semibold">{companyName}</div>
        <div className="truncate font-mono text-[11px] text-muted">{ctx.company.gstin || "Unregistered"}</div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-1">
      {/* Desktop sidebar */}
      <aside className="no-print sticky top-0 hidden h-screen w-64 shrink-0 flex-col overflow-y-auto border-r border-border bg-surface lg:flex">
        <div className="px-5 pb-5 pt-5">
          <Logo href={home} />
        </div>
        {companyCard}
        <SideNav companyId={companyId} perms={perms} apps={apps} layout={navLayout} badges={badges} />
        <div className="mt-auto px-5 pb-5 pt-6 text-[11px] text-muted">GST-ready billing · FY 20{selectedFy}</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-surface/85 px-4 backdrop-blur-md md:px-6">
          <MobileNav header={<Logo href={home} />} top={companyCard} companyId={companyId} perms={perms} apps={apps} layout={navLayout} badges={badges} />
          <div className="sm:hidden">
            <Logo href={home} size={24} />
          </div>
          <Breadcrumbs companyId={companyId} />
          <div className="ml-auto flex items-center gap-2">
            <FySwitcher companyId={companyId} fys={fys} selected={selectedFy} lockedUntil={lockedUntil} />
            <AddNewMenu companyId={companyId} perms={perms} />
            <NotificationBell companyId={ctx.companyId} initialUnread={bellUnread} initialItems={bellItems} allHref={`/c/${companyId}/notifications`} />
            <UserMenu
              name={ctx.user.name}
              email={ctx.user.email}
              roleLabel={roleNames(ctx.roles)}
              companyId={companyId}
              isOwner={can(ctx, "company.settings")}
              isSuperAdmin={await hasAdminAccess(ctx.user)}
            />
          </div>
        </header>

        {planBanner && (
          <div className="no-print flex flex-wrap items-center gap-2 border-b border-primary/20 bg-primary/5 px-4 py-2 text-[13px] md:px-6">
            <Sparkles size={15} className="shrink-0 text-primary" />
            <span>{planBanner}</span>
            {billingHref && (
              <Link href={billingHref} className="font-medium text-primary hover:underline">
                {plan?.effective.kind === "BUSINESS" ? "Renew →" : "Upgrade to Business →"}
              </Link>
            )}
          </div>
        )}
        {notCurrent && (
          <div className="no-print flex items-center gap-2 border-b border-warning/25 bg-warning-soft px-4 py-2 text-[13px] text-warning md:px-6">
            <AlertTriangle size={15} className="shrink-0" />
            <span>
              You are viewing FY 20{selectedFy}. Lists and reports default to this year
              {lockedUntil && `20${selectedFy.slice(3)}-03-31` <= lockedUntil ? " — this year is closed (read-only)." : "."}
            </span>
          </div>
        )}
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>
    </div>
  );
}
