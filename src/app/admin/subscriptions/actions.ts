"use server";

import { revalidatePath } from "next/cache";
import { ok, run, UserError, type ActionResult } from "@/lib/action";
import { adminAudit, requireAdminAction } from "@/lib/admin";
import { adminPlanInput, adminSetPlan, confirmRequest, grantPlugin, rejectRequest, savePaymentDetails, syncPlanLapses } from "@/lib/billing";
import { db } from "@/lib/db";
import type { z } from "zod";

const refresh = (companyId?: string) => {
  revalidatePath("/admin/subscriptions");
  if (companyId) revalidatePath(`/admin/companies/${companyId}`);
  revalidatePath("/c", "layout");
};

export async function adminConfirmPayment(id: string, note: string): Promise<ActionResult> {
  return run(async () => {
    const admin = await requireAdminAction("subscriptions.manage");
    const { req, detail } = await confirmRequest(id, admin.user.email, note);
    await adminAudit(admin, "billing.confirm", "billing_request", id, { companyId: req.companyId, kind: req.kind, amount: req.amount });
    refresh(req.companyId);
    return ok(undefined, `Confirmed. ${detail}`);
  });
}

export async function adminRejectPayment(id: string, reason: string): Promise<ActionResult> {
  return run(async () => {
    const admin = await requireAdminAction("subscriptions.manage");
    if (reason.trim().length < 3) throw new UserError("Tell the customer why (they'll see it)");
    await rejectRequest(id, admin.user.email, reason);
    await adminAudit(admin, "billing.reject", "billing_request", id, { reason });
    refresh();
    return ok(undefined, "Rejected. The company was told why.");
  });
}

export async function adminChangePlan(companyId: string, input: z.input<typeof adminPlanInput>): Promise<ActionResult> {
  return run(async () => {
    const admin = await requireAdminAction("subscriptions.manage");
    const data = await adminSetPlan(companyId, input);
    await adminAudit(admin, "billing.set_plan", "company", companyId, { plan: data.plan ?? null, planEndsAt: data.planEndsAt?.toISOString() ?? null, trialEndsAt: data.trialEndsAt?.toISOString() ?? null });
    refresh(companyId);
    return ok(undefined, "Plan saved");
  });
}

export async function adminGiftPlugin(companyId: string, pluginId: string): Promise<ActionResult> {
  return run(async () => {
    const admin = await requireAdminAction("subscriptions.manage");
    const plugin = await db.plugin.findUnique({ where: { id: pluginId }, select: { name: true } });
    if (!plugin) throw new UserError("Plugin not found");
    await db.$transaction((tx) => grantPlugin(tx, companyId, pluginId, admin.user.email));
    await syncPlanLapses(companyId);
    await adminAudit(admin, "billing.gift_plugin", "company", companyId, { pluginId });
    refresh(companyId);
    return ok(undefined, `${plugin.name} added to this company for life`);
  });
}

export async function adminSavePaymentDetails(input: Record<string, string>): Promise<ActionResult> {
  return run(async () => {
    const admin = await requireAdminAction("subscriptions.manage");
    await savePaymentDetails(input);
    await adminAudit(admin, "billing.payment_details", "system_state", "billing.payment");
    refresh();
    return ok(undefined, "Payment details saved. Customers see them on Plan & billing and in the Plugin shop.");
  });
}
