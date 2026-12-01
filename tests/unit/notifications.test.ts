import { describe, expect, it } from "vitest";
import { TEMPLATES } from "@/lib/email-templates";
import { channelsFor, dayBefore, effectiveSetting, gstDueReminders, NOTIFICATION_TYPES, notificationTypeDef, renderText } from "@/lib/notification-types";

const received = notificationTypeDef("share.received")!;

describe("effectiveSetting", () => {
  it("uses the defaults when the super admin saved nothing", () => {
    const s = effectiveSetting(received, null);
    expect(s).toMatchObject({ inApp: true, email: true, audience: "ACCESS", userCanMute: true, title: received.title, edited: false });
  });

  it("applies the saved row and its text overrides", () => {
    const s = effectiveSetting(received, { type: received.key, inApp: false, email: true, audience: "OWNERS", userCanMute: false, titleOverride: "New: {{number}}", bodyOverride: null });
    expect(s).toMatchObject({ inApp: false, email: true, audience: "OWNERS", userCanMute: false, title: "New: {{number}}", body: received.body, edited: true });
  });

  it("the master switches turn a channel off everywhere", () => {
    expect(effectiveSetting(received, null, { inApp: true, email: false })).toMatchObject({ inApp: true, email: false });
    expect(effectiveSetting(received, null, { inApp: false, email: true })).toMatchObject({ inApp: false, email: true });
  });
});

describe("channelsFor", () => {
  const on = { inApp: true, email: true };
  it("ignores the user's choice unless the super admin allows muting", () => {
    expect(channelsFor({ ...on, userCanMute: false }, { inApp: false, email: false })).toEqual(on);
  });
  it("narrows by the user's choice when allowed", () => {
    expect(channelsFor({ ...on, userCanMute: true }, { inApp: true, email: false })).toEqual({ inApp: true, email: false });
  });
  it("a user can't switch on what the super admin switched off", () => {
    expect(channelsFor({ inApp: true, email: false, userCanMute: true }, { inApp: true, email: true })).toEqual({ inApp: true, email: false });
  });
  it("no saved choice means everything the type sends", () => {
    expect(channelsFor({ ...on, userCanMute: true }, null)).toEqual(on);
  });
});

describe("renderText", () => {
  it("fills variables and drops empty conditional parts", () => {
    const t = "{{fromCompany}} rejected {{number}}.{{#if reason}} Reason: {{reason}}{{/if}}";
    expect(renderText(t, { fromCompany: "Blue Ocean", number: "INV/1", reason: "" })).toBe("Blue Ocean rejected INV/1.");
    expect(renderText(t, { fromCompany: "Blue Ocean", number: "INV/1", reason: "Wrong rate" })).toBe("Blue Ocean rejected INV/1. Reason: Wrong rate");
  });
  it("doesn't HTML-escape (React does)", () => {
    expect(renderText("{{a}}", { a: "A & B <x>" })).toBe("A & B <x>");
  });
});

describe("gstDueReminders", () => {
  it("GSTR-1: 3 days before and on the 11th, for the previous month", () => {
    expect(gstDueReminders("2026-12-08")).toEqual([{ returnName: "GSTR-1", period: "November 2026", dueDate: "11 Dec 2026", when: "in 3 days" }]);
    expect(gstDueReminders("2026-12-11")).toEqual([{ returnName: "GSTR-1", period: "November 2026", dueDate: "11 Dec 2026", when: "today" }]);
  });
  it("GSTR-3B on the 17th and 20th; January covers December of the year before", () => {
    expect(gstDueReminders("2027-01-17")).toEqual([{ returnName: "GSTR-3B", period: "December 2026", dueDate: "20 Jan 2027", when: "in 3 days" }]);
    expect(gstDueReminders("2027-01-20")[0]).toMatchObject({ returnName: "GSTR-3B", when: "today" });
  });
  it("nothing on other days", () => {
    for (const d of ["2026-12-01", "2026-12-09", "2026-12-12", "2026-12-19", "2026-12-31"]) expect(gstDueReminders(d)).toEqual([]);
  });
});

describe("dayBefore", () => {
  it("crosses months and years", () => {
    expect(dayBefore("2026-12-01")).toBe("2026-11-30");
    expect(dayBefore("2027-01-01")).toBe("2026-12-31");
    expect(dayBefore("2028-03-01")).toBe("2028-02-29");
  });
});

describe("catalog", () => {
  it("every type's email template exists and its text only uses its own variables", () => {
    for (const t of NOTIFICATION_TYPES) {
      expect(TEMPLATES.some((x) => x.key === t.emailTemplate), t.key).toBe(true);
      const used = [...`${t.title} ${t.body}`.matchAll(/\{\{#?(?:if\s+)?(\w+)\s*\}\}/g)].map((m) => m[1]);
      for (const v of used) expect(Object.keys(t.vars), `${t.key}: {{${v}}}`).toContain(v);
    }
  });
});
