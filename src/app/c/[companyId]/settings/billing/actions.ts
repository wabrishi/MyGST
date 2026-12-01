"use server";

import { revalidatePath } from "next/cache";
import { ok, run, UserError, type ActionResult } from "@/lib/action";
import { audit } from "@/lib/audit";
import { cancelRequest, createRequest, type requestInput } from "@/lib/billing";
import { canAny } from "@/lib/permissions";
import { requireCompany } from "@/lib/tenant";
import type { z } from "zod";

const refresh = (companyId: string) => {
  revalidatePath(`/c/${companyId}/settings/billing`);
  revalidatePath(`/c/${companyId}/settings/shop`);
};

/** "I've paid": the Business plan (company.settings) or a shop plugin (settings.plugins). */
export async function sendPaymentRequest(companyId: string, input: z.input<typeof requestInput>): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireCompany(companyId, input.kind === "PLAN" ? "company.settings" : "settings.plugins");
    const req = await createRequest(ctx.companyId, ctx.user.id, input);
    await audit(ctx, "request", "billing_request", req.id, { kind: req.kind, amount: req.amount, reference: req.reference });
    refresh(ctx.companyId);
    return ok(undefined, "Thanks! We'll check the payment and confirm it, usually within a working day. You'll get a notification.");
  });
}

export async function cancelPaymentRequest(companyId: string, id: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireCompany(companyId);
    if (!canAny(ctx, ["company.settings", "settings.plugins"])) throw new UserError("You don't have permission to do that");
    await cancelRequest(ctx.companyId, id);
    await audit(ctx, "cancel", "billing_request", id);
    refresh(ctx.companyId);
    return ok(undefined, "Request cancelled");
  });
}
