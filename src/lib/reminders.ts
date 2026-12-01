import "server-only";
import { db } from "./db";
import { formatINR } from "./gst/calc";
import { todayIST } from "./gst/fy";
import { dayBefore, gstDueReminders } from "./notification-types";
import { planExpiryReminders } from "./billing";
import { notify } from "./notify";
import { openReceivables } from "./payments";

/**
 * Daily reminders, run from /api/cron/tick: the first tick after 8 AM (India time) sends them, later
 * ticks that day do nothing. Types switched off in Admin → Notifications create nothing.
 */
const LAST_RUN_KEY = "reminders.lastRun";

export async function runDailyReminders(now = new Date()) {
  const today = todayIST(now);
  if (new Date(now.getTime() + 330 * 60_000).getUTCHours() < 8) return { ran: false, notified: 0 };
  const last = await db.systemState.findUnique({ where: { key: LAST_RUN_KEY } });
  if ((last?.value as { date?: string } | null)?.date === today) return { ran: false, notified: 0 };
  // Claim the day first so overlapping ticks don't both send.
  await db.systemState.upsert({ where: { key: LAST_RUN_KEY }, create: { key: LAST_RUN_KEY, value: { date: today } }, update: { value: { date: today } } });

  const companies = await db.company.findMany({ where: { suspendedAt: null }, select: { id: true, gstin: true } });
  const yesterday = dayBefore(today);
  const due = gstDueReminders(today);
  let notified = 0;
  for (const c of companies) {
    try {
      notified += await overdueDigest(c.id, yesterday);
      if (c.gstin) {
        for (const r of due) {
          notified += await notify("reminder.gst_due", {
            companyId: c.id,
            permissions: ["reports.view"],
            url: `/c/${c.id}/reports/${r.returnName === "GSTR-1" ? "gstr1" : "gstr3b"}`,
            vars: { returnName: r.returnName, period: r.period, dueDate: r.dueDate, when: r.when },
          });
        }
      }
    } catch (e) {
      console.error(`[reminders] company ${c.id}:`, (e as Error).message);
    }
  }
  notified += await planExpiryReminders(now).catch((e: Error) => {
    console.error("[reminders] plan expiry:", e.message);
    return 0;
  });
  return { ran: true, notified };
}

/** Invoices whose due date (or invoice date, when there's none) was yesterday and still have a balance. */
async function overdueDigest(companyId: string, yesterday: string) {
  const items = (await openReceivables(db, companyId)).filter((r) => (r.dueDate || r.date) === yesterday);
  if (!items.length) return 0;
  const names = await db.document.findMany({ where: { id: { in: items.map((i) => i.id) } }, select: { id: true, partyName: true } });
  const party = new Map(names.map((d) => [d.id, d.partyName]));
  const shown = items.slice(0, 10).map((i) => `${i.number} (${party.get(i.id) ?? ""})`);
  return notify("reminder.overdue", {
    companyId,
    permissions: ["payments.view"],
    url: `/c/${companyId}/reports/outstanding`,
    vars: {
      count: String(items.length),
      amount: formatINR(items.reduce((s, i) => s + i.balance, 0)),
      list: shown.join(", ") + (items.length > shown.length ? ` and ${items.length - shown.length} more` : ""),
    },
  });
}
