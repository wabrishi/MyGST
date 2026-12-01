"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ok, run, UserError, type ActionResult } from "@/lib/action";
import { adminAudit, requireAdminAction } from "@/lib/admin";
import { db } from "@/lib/db";
import { usedVars } from "@/lib/email-templates";
import { notificationTypeDef } from "@/lib/notification-types";
import { deliverEmailsSoon, notify, setGlobalSwitches, type Recipient } from "@/lib/notify";
import { BUILTIN_ROLE_ID } from "@/lib/permissions";

const refresh = () => revalidatePath("/admin/notifications");

export async function adminSaveGlobalSwitches(value: { inApp: boolean; email: boolean }): Promise<ActionResult> {
  return run(async () => {
    const admin = await requireAdminAction("notifications.manage");
    const v = { inApp: !!value.inApp, email: !!value.email };
    await setGlobalSwitches(v);
    await adminAudit(admin, "notifications.global", "notification_setting", null, v);
    refresh();
    return ok(undefined, `Saved. In-app notifications are ${v.inApp ? "on" : "off"}; email notifications are ${v.email ? "on" : "off"}.`);
  });
}

const typeInput = z.object({
  inApp: z.boolean(),
  email: z.boolean(),
  audience: z.enum(["OWNERS", "ACCESS"]),
  userCanMute: z.boolean(),
  title: z.string().trim().min(1, "Enter a title").max(200),
  body: z.string().trim().min(1, "Enter a message").max(2000),
});

export async function adminSaveNotificationType(type: string, raw: z.input<typeof typeInput>): Promise<ActionResult> {
  return run(async () => {
    const admin = await requireAdminAction("notifications.manage");
    const def = notificationTypeDef(type);
    if (!def) throw new UserError("Unknown notification type");
    const v = typeInput.parse(raw);
    const unknown = usedVars(`${v.title} ${v.body}`).filter((x) => !(x in def.vars));
    if (unknown.length) throw new UserError(`Unknown variable${unknown.length > 1 ? "s" : ""}: ${unknown.map((x) => `{{${x}}}`).join(", ")}`);
    const data = {
      inApp: v.inApp,
      email: v.email,
      audience: v.audience,
      userCanMute: v.userCanMute,
      titleOverride: v.title === def.title ? null : v.title,
      bodyOverride: v.body === def.body ? null : v.body,
      updatedBy: admin.user.email,
    };
    await db.notificationSetting.upsert({ where: { type }, create: { type, ...data }, update: data });
    await adminAudit(admin, "notifications.type.update", "notification_setting", type, { inApp: v.inApp, email: v.email, audience: v.audience, userCanMute: v.userCanMute });
    refresh();
    return ok(undefined, `"${def.label}" saved`);
  });
}

export async function adminResetNotificationType(type: string): Promise<ActionResult> {
  return run(async () => {
    const admin = await requireAdminAction("notifications.manage");
    const def = notificationTypeDef(type);
    if (!def) throw new UserError("Unknown notification type");
    await db.notificationSetting.deleteMany({ where: { type } });
    await adminAudit(admin, "notifications.type.reset", "notification_setting", type);
    refresh();
    return ok(undefined, `"${def.label}" is back to the default`);
  });
}

/* ---------- Announcements ---------- */

const audienceInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ALL_USERS") }),
  z.object({ kind: z.literal("OWNERS") }),
  z.object({ kind: z.literal("COMPANY"), companyId: z.string().trim().min(1, "Choose a company") }),
  z.object({ kind: z.literal("USER"), email: z.string().trim().toLowerCase().email("Enter the user's email") }),
]);
export type AnnouncementAudience = z.input<typeof audienceInput>;

async function audienceUsers(a: z.output<typeof audienceInput>): Promise<Recipient[]> {
  const select = { id: true, email: true, name: true } as const;
  switch (a.kind) {
    case "ALL_USERS":
      return db.user.findMany({ where: { disabledAt: null }, select });
    case "OWNERS":
      return db.user.findMany({
        where: { disabledAt: null, memberships: { some: { company: { suspendedAt: null }, roles: { some: { roleId: BUILTIN_ROLE_ID.OWNER } } } } },
        select,
      });
    case "COMPANY":
      return db.user.findMany({ where: { disabledAt: null, memberships: { some: { companyId: a.companyId } } }, select });
    case "USER": {
      const u = await db.user.findUnique({ where: { email: a.email }, select: { ...select, disabledAt: true } });
      if (!u) throw new UserError(`No user with the email ${a.email}`);
      if (u.disabledAt) throw new UserError("That user is disabled");
      return [{ id: u.id, email: u.email, name: u.name }];
    }
  }
}

/** How many people an audience reaches (shown before sending). */
export async function adminCountAudience(raw: AnnouncementAudience): Promise<ActionResult<{ count: number }>> {
  return run(async () => {
    await requireAdminAction("notifications.manage");
    return ok({ count: (await audienceUsers(audienceInput.parse(raw))).length });
  });
}

const announcementInput = z.object({
  title: z.string().trim().min(3, "Enter a title").max(200),
  message: z.string().trim().min(3, "Write the message").max(5000),
  url: z
    .string()
    .trim()
    .max(500)
    .refine((v) => !v || /^https?:\/\//.test(v) || v.startsWith("/"), "Use a full link (https://…) or a path starting with /")
    .default(""),
  inApp: z.boolean(),
  email: z.boolean(),
  audience: audienceInput,
});

export async function adminSendAnnouncement(raw: z.input<typeof announcementInput>): Promise<ActionResult<{ recipients: number }>> {
  return run(async () => {
    const admin = await requireAdminAction("notifications.manage");
    const v = announcementInput.parse(raw);
    if (!v.inApp && !v.email) throw new UserError("Choose in-app, email or both");
    const users = await audienceUsers(v.audience);
    if (!users.length) throw new UserError("Nobody is in that audience");
    const broadcast = await db.notificationBroadcast.create({
      data: { title: v.title, body: v.message, url: v.url || null, audience: v.audience, inApp: v.inApp, email: v.email, sentBy: admin.user.email },
    });
    const count = await notify("announcement", {
      recipients: users,
      channels: { inApp: v.inApp, email: v.email },
      url: v.url || null,
      vars: { title: v.title, message: v.message },
      broadcastId: broadcast.id,
    });
    await db.notificationBroadcast.update({ where: { id: broadcast.id }, data: { recipients: count } });
    await adminAudit(admin, "notifications.announce", "notification_broadcast", broadcast.id, { title: v.title, audience: v.audience, inApp: v.inApp, email: v.email, recipients: count });
    refresh();
    if (!count) throw new UserError("Nothing was sent: in-app or email notifications are switched off for the whole platform (Settings tab).");
    return ok({ recipients: count }, `Announcement sent to ${count} ${count === 1 ? "person" : "people"}${v.email ? ". Emails go out in the background." : "."}`);
  });
}

/* ---------- Delivery log ---------- */

export async function adminRetryEmails(ids: string[] | "failed"): Promise<ActionResult> {
  return run(async () => {
    const admin = await requireAdminAction("notifications.manage");
    const r = await db.notification.updateMany({
      where: { emailStatus: "FAILED", ...(ids !== "failed" && { id: { in: ids.slice(0, 500) } }) },
      data: { emailStatus: "PENDING", emailAttempts: 0, emailError: null },
    });
    await adminAudit(admin, "notifications.retry", "notification", null, { count: r.count });
    await deliverEmailsSoon();
    refresh();
    return ok(undefined, r.count ? `Retrying ${r.count} email${r.count === 1 ? "" : "s"}` : "No failed emails to retry");
  });
}
