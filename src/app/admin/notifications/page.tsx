import { Card, CardHeader, FilterPills, PageHeader, Table, Td, Th } from "@/components/ui";
import { Pager, pageFrom } from "@/components/pager";
import type { Prisma } from "@/generated/prisma/client";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { mailEnabled } from "@/lib/mail";
import { NOTIFICATION_TYPES, notificationTypeDef } from "@/lib/notification-types";
import { allSettings, globalSwitches } from "@/lib/notify";
import { AnnounceForm } from "./announce-form";
import { EmailStatusBadge, RetryButton } from "./log-actions";
import { GlobalSwitchesForm, TypeSettings } from "./settings-form";

export const metadata = { title: "Notifications" };

const TABS = [
  ["", "Settings"],
  ["announce", "Send announcement"],
  ["log", "Delivery log"],
] as const;
const LOG_SIZE = 50;

/** Admin → Notifications: what gets sent, to whom, on which channel; announcements; delivery log. */
export default async function AdminNotificationsPage({ searchParams }: PageProps<"/admin/notifications">) {
  await requireAdmin("notifications.manage");
  const sp = await searchParams;
  const tab = sp.tab === "announce" || sp.tab === "log" ? sp.tab : "";

  return (
    <>
      <PageHeader
        title="Notifications"
        subtitle={
          mailEnabled()
            ? "Decide which notifications MyGSTBook sends, in the app and by email, and who gets them."
            : "Decide which notifications MyGSTBook sends, in the app and by email, and who gets them. Email isn't configured yet (SMTP_HOST), so emails are printed in the server log."
        }
      />
      <div className="mb-4">
        <FilterPills active={tab} items={TABS.map(([v, l]) => ({ value: v, label: l, href: v ? `/admin/notifications?tab=${v}` : "/admin/notifications" }))} />
      </div>
      {tab === "" && <SettingsTab />}
      {tab === "announce" && <AnnounceTab />}
      {tab === "log" && <LogTab sp={sp} />}
    </>
  );
}

async function SettingsTab() {
  const [global, settings] = await Promise.all([globalSwitches(), allSettings(true)]);
  const rows = settings.map((s) => ({
    key: s.def.key,
    group: s.def.group,
    label: s.def.label,
    description: s.def.description,
    who: s.def.who,
    vars: Object.entries(s.def.vars).map(([k, v]) => ({ name: k, help: v.help })),
    defaults: { title: s.def.title, body: s.def.body },
    emailTemplate: s.def.emailTemplate,
    perMessage: !!s.def.perMessage,
    inApp: s.inApp,
    email: s.email,
    audience: s.audience,
    userCanMute: s.userCanMute,
    title: s.title,
    body: s.body,
    edited: s.edited,
  }));
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader title="Master switches" description="Turn a channel off here to stop it for every notification type, without changing the settings below." />
        <div className="px-5 pb-5">
          <GlobalSwitchesForm initial={global} />
        </div>
      </Card>
      <TypeSettings rows={rows} />
    </div>
  );
}

async function AnnounceTab() {
  const [companies, recent] = await Promise.all([
    db.company.findMany({ where: { suspendedAt: null }, select: { id: true, legalName: true, tradeName: true, gstin: true }, orderBy: { legalName: "asc" }, take: 2000 }),
    db.notificationBroadcast.findMany({ orderBy: { createdAt: "desc" }, take: 20 }),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader title="New announcement" description="Shows in the bell of everyone in the audience, and/or goes out by email. Use it for maintenance windows, new features or important changes." />
        <div className="px-5 pb-5">
          <AnnounceForm companies={companies.map((c) => ({ id: c.id, name: c.tradeName || c.legalName, gstin: c.gstin }))} />
        </div>
      </Card>
      <Card>
        <CardHeader title="Sent announcements" />
        {recent.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-muted">No announcements yet.</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Sent</Th>
                <Th>Title</Th>
                <Th>Audience</Th>
                <Th>Channels</Th>
                <Th className="text-right">People</Th>
                <Th>By</Th>
              </tr>
            </thead>
            <tbody>
              {recent.map((b) => (
                <tr key={b.id}>
                  <Td className="whitespace-nowrap text-xs text-muted">{fmtTime(b.createdAt)}</Td>
                  <Td className="max-w-xs">
                    <div className="font-medium">{b.title}</div>
                    <div className="line-clamp-1 text-xs text-muted">{b.body}</div>
                  </Td>
                  <Td className="text-sm">{audienceLabel(b.audience, companies)}</Td>
                  <Td className="text-sm">{[b.inApp && "In app", b.email && "Email"].filter(Boolean).join(", ")}</Td>
                  <Td className="text-right tabular-nums">{b.recipients}</Td>
                  <Td className="text-xs text-muted">{b.sentBy}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}

const STATUSES = ["PENDING", "SENT", "FAILED", "NONE"] as const;

async function LogTab({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const type = typeof sp.type === "string" && notificationTypeDef(sp.type) ? sp.type : "";
  const status = typeof sp.status === "string" && (STATUSES as readonly string[]).includes(sp.status) ? (sp.status as (typeof STATUSES)[number]) : "";
  const page = pageFrom(sp);
  const where: Prisma.NotificationWhereInput = { ...(type && { type }), ...(status && { emailStatus: status }) };
  const [rows, failed] = await Promise.all([
    db.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * LOG_SIZE,
      take: LOG_SIZE + 1,
      include: { user: { select: { email: true } } },
    }),
    db.notification.count({ where: { emailStatus: "FAILED" } }),
  ]);
  const companyIds = [...new Set(rows.map((r) => r.companyId).filter((x): x is string => !!x))];
  const companies = new Map((await db.company.findMany({ where: { id: { in: companyIds } }, select: { id: true, legalName: true, tradeName: true } })).map((c) => [c.id, c.tradeName || c.legalName]));
  const href = (over: Record<string, string>) => {
    const p = new URLSearchParams({ tab: "log", ...(type && { type }), ...(status && { status }), ...over });
    for (const [k, v] of [...p]) if (!v) p.delete(k);
    return `/admin/notifications?${p}`;
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <FilterPills active={type} items={[{ value: "", label: "All types", href: href({ type: "" }) }, ...NOTIFICATION_TYPES.map((t) => ({ value: t.key, label: t.label, href: href({ type: t.key }) }))]} />
        <FilterPills
          active={status}
          items={[
            { value: "", label: "Any email status", href: href({ status: "" }) },
            { value: "PENDING", label: "Queued", href: href({ status: "PENDING" }) },
            { value: "SENT", label: "Sent", href: href({ status: "SENT" }) },
            { value: "FAILED", label: `Failed${failed ? ` (${failed})` : ""}`, href: href({ status: "FAILED" }) },
            { value: "NONE", label: "No email", href: href({ status: "NONE" }) },
          ]}
        />
        {failed > 0 && <RetryButton ids="failed" label={`Retry all ${failed} failed`} />}
      </div>
      <Card>
        {rows.length === 0 ? (
          <p className="p-5 text-sm text-muted">Nothing here yet.</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>When</Th>
                <Th>Notification</Th>
                <Th>To</Th>
                <Th>In app</Th>
                <Th>Email</Th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, LOG_SIZE).map((n) => (
                <tr key={n.id}>
                  <Td className="whitespace-nowrap text-xs text-muted">{fmtTime(n.createdAt)}</Td>
                  <Td className="max-w-sm">
                    <div className="text-[11px] uppercase tracking-wider text-muted">{notificationTypeDef(n.type)?.label ?? n.type}</div>
                    <div className="line-clamp-2 text-sm">{n.title}</div>
                  </Td>
                  <Td className="text-sm">
                    <div>{n.user.email}</div>
                    {n.companyId && <div className="text-xs text-muted">{companies.get(n.companyId) ?? "Deleted company"}</div>}
                  </Td>
                  <Td className="text-sm">{!n.inApp ? <span className="text-muted">Off</span> : n.readAt ? "Read" : "Unread"}</Td>
                  <Td className="text-sm">
                    <div className="flex items-center gap-2">
                      <EmailStatusBadge status={n.emailStatus} />
                      {n.emailStatus === "FAILED" && <RetryButton ids={[n.id]} label="Retry" />}
                    </div>
                    {n.emailError && <div className="mt-1 max-w-xs text-xs text-red-600">{n.emailError}</div>}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <Pager page={page} hasMore={rows.length > LOG_SIZE} basePath="/admin/notifications" searchParams={{ ...sp, tab: "log" }} />
      </Card>
    </div>
  );
}

const fmtTime = (d: Date) =>
  d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

function audienceLabel(raw: unknown, companies: Array<{ id: string; legalName: string; tradeName: string }>) {
  const a = (raw ?? {}) as { kind?: string; companyId?: string; email?: string };
  if (a.kind === "ALL_USERS") return "All users";
  if (a.kind === "OWNERS") return "All company owners";
  if (a.kind === "COMPANY") {
    const c = companies.find((x) => x.id === a.companyId);
    return `Company: ${c ? c.tradeName || c.legalName : "—"}`;
  }
  if (a.kind === "USER") return `User: ${a.email}`;
  return "—";
}
