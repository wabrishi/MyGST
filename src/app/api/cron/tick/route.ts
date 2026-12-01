import { timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { syncPlanLapses } from "@/lib/billing";
import { deliverPending } from "@/lib/events/outbox";
import { deliverNotificationEmails, pruneNotifications } from "@/lib/notify";
import { runDueJobs } from "@/lib/plugins/jobs";
import { runDailyReminders } from "@/lib/reminders";

/**
 * Event dispatcher (ARCHITECTURE.md §5). Call every minute from a Hostinger Cron Job:
 *   * * * * *  curl -fsS -H "Authorization: Bearer <CRON_SECRET>" https://your-domain/api/cron/tick
 * Events are also delivered right after the request that created them; this is the retry safety net.
 */
const same = (a: string, b: string | undefined) => !!b && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

async function handle(request: Request) {
  if (!process.env.CRON_SECRET && !process.env.MYGST_INTERNAL_CRON_TOKEN) return Response.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? new URL(request.url).searchParams.get("key") ?? "";
  if (!same(given, process.env.CRON_SECRET) && !same(given, process.env.MYGST_INTERNAL_CRON_TOKEN)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const events = await deliverPending({ limit: 100 });
  // Plugin jobs (api.schedule): hourly / daily per company.
  const jobs = await runDueJobs().catch((e: Error) => {
    console.error("[plugins] jobs:", e.message);
    return { ran: 0, failed: 0, more: false };
  });
  // Notifications: daily reminders (once a day, after 8 AM IST), then queued emails (retries included).
  const reminders = await runDailyReminders().catch((e: Error) => {
    console.error("[reminders]:", e.message);
    return { ran: false, notified: 0 };
  });
  const emails = await deliverNotificationEmails(100).catch((e: Error) => {
    console.error("[notify] emails:", e.message);
    return { sent: 0, failed: 0 };
  });
  const notificationsPruned = await pruneNotifications().catch(() => 0);
  // Bought plugins pause while a company's paid plan has lapsed, and resume on renewal.
  const plans = await syncPlanLapses().catch((e: Error) => {
    console.error("[billing] plan lapses:", e.message);
    return { paused: 0, resumed: 0 };
  });
  // Housekeeping (cheap, indexed): plugin logs older than 30 days.
  const pruned = await db.pluginLog.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 30 * 864e5) } } }).catch(() => ({ count: 0 }));
  // Shown on Admin → System ("cron last ran").
  await db.systemState
    .upsert({ where: { key: "cron.lastTick" }, create: { key: "cron.lastTick", value: { at: new Date().toISOString(), events } }, update: { value: { at: new Date().toISOString(), events } } })
    .catch(() => {});
  return Response.json({ events, jobs, reminders, emails, notificationsPruned, plans, pluginLogsPruned: pruned.count });
}

export const GET = handle;
export const POST = handle;
