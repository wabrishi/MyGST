import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { sendTemplate } from "./email-render";
import { mailErrorMessage } from "./mail";
import {
  channelsFor,
  DEFAULT_GLOBAL,
  effectiveSetting,
  NOTIFICATION_TYPES,
  notificationTypeDef,
  renderText,
  type EffectiveSetting,
  type GlobalSwitches,
  type NotificationType,
} from "./notification-types";
import { BUILTIN_ROLE_ID, type Permission } from "./permissions";
import { memberGrants, ROLES_SELECT } from "./tenant";

/**
 * Notifications (in-app + email), controlled by the super admin in Admin → Notifications.
 * notify() records one row per recipient; emails are queued on the row and sent right after the
 * request (and retried by /api/cron/tick). Nothing here ever fails the caller.
 */

const GLOBAL_KEY = "notifications.global";
const MAX_EMAIL_ATTEMPTS = 3;

export async function globalSwitches(): Promise<GlobalSwitches> {
  const row = await db.systemState.findUnique({ where: { key: GLOBAL_KEY } }).catch(() => null);
  const v = (row?.value ?? {}) as Partial<GlobalSwitches>;
  return { inApp: v.inApp ?? DEFAULT_GLOBAL.inApp, email: v.email ?? DEFAULT_GLOBAL.email };
}

export async function setGlobalSwitches(value: GlobalSwitches) {
  await db.systemState.upsert({ where: { key: GLOBAL_KEY }, create: { key: GLOBAL_KEY, value: { ...value } }, update: { value: { ...value } } });
}

/** Every type with the super admin's settings applied (without the global switches when `raw`). */
export async function allSettings(raw = false): Promise<EffectiveSetting[]> {
  const [rows, global] = await Promise.all([db.notificationSetting.findMany().catch(() => []), raw ? DEFAULT_GLOBAL : globalSwitches()]);
  return NOTIFICATION_TYPES.map((def) => effectiveSetting(def, rows.find((r) => r.type === def.key), global));
}

export async function settingFor(type: NotificationType): Promise<EffectiveSetting> {
  const def = notificationTypeDef(type)!;
  const [row, global] = await Promise.all([db.notificationSetting.findUnique({ where: { type } }).catch(() => null), globalSwitches()]);
  return effectiveSetting(def, row, global);
}

export interface Recipient {
  id: string;
  email: string;
  name: string;
}

/** Active members of a company: owners only, or everyone whose roles grant one of `perms`. */
export async function companyRecipients(companyId: string, audience: "OWNERS" | "ACCESS", perms: Permission[]): Promise<Recipient[]> {
  const members = await db.membership.findMany({
    where: { companyId, user: { disabledAt: null } },
    select: { user: { select: { id: true, email: true, name: true } }, ...ROLES_SELECT },
  });
  return members
    .filter((m) => {
      if (m.roles.some((r) => r.role.id === BUILTIN_ROLE_ID.OWNER)) return true;
      if (audience === "OWNERS") return false;
      const { permissions } = memberGrants(m.roles);
      return perms.length === 0 || perms.some((p) => permissions.has(p));
    })
    .map((m) => m.user);
}

export interface NotifyInput {
  companyId?: string | null;
  /** Variables for the in-app text and the email template. */
  vars: Record<string, string>;
  /** App path (e.g. /c/…/received/…); made absolute for emails. */
  url?: string | null;
  /** Who may get it when the audience is "Everyone with access". */
  permissions?: Permission[];
  /** Explicit recipients instead of the company's members (announcements). */
  recipients?: Recipient[];
  /** Announcements: channels chosen per message (still subject to the global switches). */
  channels?: { inApp: boolean; email: boolean };
  broadcastId?: string;
}

/** Records a notification for everyone it's meant for. Returns how many people got it. */
export async function notify(type: NotificationType, input: NotifyInput): Promise<number> {
  try {
    const setting = await settingFor(type);
    const global = await globalSwitches();
    const base = input.channels
      ? { inApp: global.inApp && input.channels.inApp, email: global.email && input.channels.email, userCanMute: false }
      : setting;
    if (!base.inApp && !base.email) return 0;

    const recipients =
      input.recipients ?? (input.companyId ? await companyRecipients(input.companyId, setting.audience, input.permissions ?? []) : []);
    if (!recipients.length) return 0;

    const prefs = base.userCanMute
      ? await db.notificationPref.findMany({ where: { type, userId: { in: recipients.map((r) => r.id) } } })
      : [];
    const title = renderText(setting.title, input.vars).slice(0, 200);
    const body = renderText(setting.body, input.vars);
    const rows: Prisma.NotificationCreateManyInput[] = [];
    for (const r of recipients) {
      const ch = channelsFor(base, prefs.find((p) => p.userId === r.id));
      if (!ch.inApp && !ch.email) continue;
      rows.push({
        userId: r.id,
        companyId: input.companyId ?? null,
        type,
        title,
        body,
        url: input.url ?? null,
        vars: input.vars,
        inApp: ch.inApp,
        emailStatus: ch.email && r.email ? "PENDING" : "NONE",
        broadcastId: input.broadcastId ?? null,
      });
    }
    for (let i = 0; i < rows.length; i += 500) await db.notification.createMany({ data: rows.slice(i, i + 500) });
    if (rows.some((r) => r.emailStatus === "PENDING")) await deliverEmailsSoon();
    return rows.length;
  } catch (e) {
    console.error(`[notify] ${type} failed:`, (e as Error).message);
    return 0;
  }
}

const appUrl = () => (process.env.APP_URL || process.env.BETTER_AUTH_URL || "").trim().replace(/^["']|["']$/g, "").replace(/\/+$/, "");

/** Sends queued notification emails right after the current request (the cron tick retries). */
export async function deliverEmailsSoon() {
  try {
    const { after } = await import("next/server");
    after(() => deliverNotificationEmails(50).catch((e) => console.error("[notify] email delivery failed:", e)));
  } catch {
    // Outside a request: the cron tick sends them.
  }
}

/** Sends due notification emails. Each row is claimed first so two runs never send the same one. */
export async function deliverNotificationEmails(limit = 50) {
  await db.notification.updateMany({
    where: { emailStatus: "SENDING", emailAt: { lt: new Date(Date.now() - 5 * 60_000) } },
    data: { emailStatus: "PENDING" },
  });
  const due = await db.notification.findMany({
    where: { emailStatus: "PENDING" },
    orderBy: { createdAt: "asc" },
    take: limit,
    include: { user: { select: { email: true, name: true, disabledAt: true } } },
  });
  let sent = 0;
  let failed = 0;
  const companies = new Map<string, string>();
  const pdfs = new Map<string, Awaited<ReturnType<typeof shareAttachment>>>();
  for (const n of due) {
    const claimed = await db.notification.updateMany({
      where: { id: n.id, emailStatus: "PENDING" },
      data: { emailStatus: "SENDING", emailAt: new Date(), emailAttempts: { increment: 1 } },
    });
    if (claimed.count !== 1) continue;
    if (n.user.disabledAt) {
      await db.notification.update({ where: { id: n.id }, data: { emailStatus: "FAILED", emailError: "User is disabled" } });
      continue;
    }
    try {
      const def = notificationTypeDef(n.type);
      if (!def) throw new Error(`Unknown notification type ${n.type}`);
      const vars = { ...((n.vars ?? {}) as Record<string, string>) };
      if (n.companyId && !companies.has(n.companyId)) {
        const c = await db.company.findUnique({ where: { id: n.companyId }, select: { legalName: true, tradeName: true } });
        companies.set(n.companyId, c ? c.tradeName || c.legalName : "");
      }
      let attachments: Array<{ filename: string; content: Buffer; contentType: string }> = [];
      if (n.type === "share.received" && vars.shareId) {
        if (!pdfs.has(vars.shareId)) pdfs.set(vars.shareId, await shareAttachment(vars.shareId));
        const pdf = pdfs.get(vars.shareId);
        attachments = pdf ? [pdf] : [];
      }
      await sendTemplate(def.emailTemplate, n.user.email, {
        ...vars,
        name: n.user.name,
        companyName: vars.companyName || (n.companyId ? companies.get(n.companyId) : "") || "",
        url: n.url ? (/^https?:/.test(n.url) ? n.url : `${appUrl()}${n.url}`) : "",
        attached: attachments.length ? "yes" : "",
      }, { attachments });
      await db.notification.update({ where: { id: n.id }, data: { emailStatus: "SENT", emailError: null, emailAt: new Date() } });
      sent++;
    } catch (e) {
      failed++;
      const msg = (e as Error).message || mailErrorMessage(e, n.user.email);
      await db.notification.update({
        where: { id: n.id },
        data: { emailStatus: n.emailAttempts + 1 >= MAX_EMAIL_ATTEMPTS ? "FAILED" : "PENDING", emailError: msg.slice(0, 300) },
      });
    }
  }
  return { sent, failed };
}

/** The sender's PDF for a received document (null for payments, or when it can't be made). */
async function shareAttachment(shareId: string) {
  try {
    const s = await db.sharedDocument.findUnique({ where: { id: shareId }, include: { fromCompany: true } });
    if (!s) return null;
    const { pdfFileName, sharedDocumentPdf } = await import("./share-pdf"); // lazy: share-pdf → documents → sharing → this file
    const pdf = await sharedDocumentPdf(s, s.fromCompany);
    return pdf ? { filename: pdfFileName(s.number), content: pdf, contentType: "application/pdf" } : null;
  } catch (e) {
    console.error("[notify] PDF attachment failed:", (e as Error).message);
    return null;
  }
}

/** Cron housekeeping: read notifications after 90 days, everything after 180. */
export async function pruneNotifications() {
  const day = 864e5;
  const now = Date.now();
  const a = await db.notification.deleteMany({ where: { readAt: { not: null }, createdAt: { lt: new Date(now - 90 * day) } } });
  const b = await db.notification.deleteMany({ where: { createdAt: { lt: new Date(now - 180 * day) } } });
  return a.count + b.count;
}

/* ---------- Reading (the bell, the list) ---------- */

/** In-app notifications a user sees in a company: that company's, plus platform-wide ones. */
export const inboxWhere = (userId: string, companyId: string | null): Prisma.NotificationWhereInput => ({
  userId,
  inApp: true,
  OR: [{ companyId: null }, ...(companyId ? [{ companyId }] : [])],
});

export async function unreadCount(userId: string, companyId: string | null) {
  return db.notification.count({ where: { ...inboxWhere(userId, companyId), readAt: null } }).catch(() => 0);
}

export async function latestNotifications(userId: string, companyId: string | null, take = 10) {
  return db.notification
    .findMany({ where: inboxWhere(userId, companyId), orderBy: { createdAt: "desc" }, take, select: { id: true, type: true, title: true, body: true, url: true, readAt: true, createdAt: true } })
    .catch(() => []);
}
