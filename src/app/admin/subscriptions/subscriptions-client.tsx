"use client";

import { Check, Gift, Pencil, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAction } from "@/components/form-utils";
import { Alert, Button, Field, Input, Select, Textarea } from "@/components/ui";
import type { PaymentDetails } from "@/lib/billing";
import { adminChangePlan, adminConfirmPayment, adminGiftPlugin, adminRejectPayment, adminSavePaymentDetails } from "./actions";

/** Confirm (plan / plugin turns on) or reject (with a reason the customer sees). */
export function DecideRequest({ id }: { id: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"idle" | "reject">("idle");
  const [reason, setReason] = useState("");
  const confirm = useAction(adminConfirmPayment);
  const reject = useAction(adminRejectPayment);
  const busy = confirm.pending || reject.pending;
  return (
    <div className="flex flex-col gap-2">
      {mode === "idle" ? (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={busy}
            onClick={async () => {
              if (!window.confirm("Have you received this payment in your account? Confirming turns the plan or plugin on now.")) return;
              if ((await confirm.execute(id, ""))?.ok) router.refresh();
            }}
          >
            <Check size={14} /> Confirm payment
          </Button>
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => setMode("reject")}>
            <X size={14} /> Reject
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="We couldn't find a payment with this reference." autoFocus />
          <div className="flex gap-2">
            <Button size="sm" variant="danger" disabled={busy} onClick={async () => (await reject.execute(id, reason))?.ok && router.refresh()}>
              Reject
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setMode("idle")}>
              Back
            </Button>
          </div>
        </div>
      )}
      {(confirm.error || reject.error) && <Alert>{confirm.error || reject.error}</Alert>}
      {confirm.message && <Alert kind="success">{confirm.message}</Alert>}
    </div>
  );
}

/** Set a company's plan by hand (Enterprise, a free extension, a longer trial) or give it a plugin. */
export function PlanEditor({ companyId, plan, planEndsAt, trialEndsAt, plugins }: { companyId: string; plan: "FREE" | "BUSINESS" | "ENTERPRISE"; planEndsAt: string; trialEndsAt: string; plugins: Array<{ id: string; name: string }> }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ plan, planEndsAt, trialEndsAt });
  const [gift, setGift] = useState("");
  const save = useAction(adminChangePlan);
  const give = useAction(adminGiftPlugin);
  if (!open) {
    return (
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        <Pencil size={13} /> Change
      </Button>
    );
  }
  return (
    <div className="ml-auto flex max-w-xs flex-col gap-2 text-left">
      <Field label="Plan">
        <Select value={v.plan} onChange={(e) => setV({ ...v, plan: e.target.value as typeof plan })}>
          <option value="FREE">Free</option>
          <option value="BUSINESS">Business</option>
          <option value="ENTERPRISE">Enterprise</option>
        </Select>
      </Field>
      {v.plan !== "FREE" && (
        <Field label={v.plan === "ENTERPRISE" ? "Ends on (optional)" : "Paid until"}>
          <Input type="date" value={v.planEndsAt} onChange={(e) => setV({ ...v, planEndsAt: e.target.value })} required={v.plan === "BUSINESS"} />
        </Field>
      )}
      <Field label="Trial ends on (optional)">
        <Input type="date" value={v.trialEndsAt} onChange={(e) => setV({ ...v, trialEndsAt: e.target.value })} />
      </Field>
      <div className="flex gap-2">
        <Button size="sm" disabled={save.pending} onClick={async () => (await save.execute(companyId, v))?.ok && router.refresh()}>
          Save
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Close
        </Button>
      </div>
      {plugins.length > 0 && (
        <div className="mt-2 flex items-end gap-2 border-t border-border pt-3">
          <Field label="Give a plugin (free, for life)">
            <Select value={gift} onChange={(e) => setGift(e.target.value)}>
              <option value="">Choose…</option>
              {plugins.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Button size="sm" variant="secondary" disabled={!gift || give.pending} onClick={async () => (await give.execute(companyId, gift))?.ok && router.refresh()}>
            <Gift size={13} /> Give
          </Button>
        </div>
      )}
      {(save.error || give.error) && <Alert>{save.error || give.error}</Alert>}
      {(save.message || give.message) && <Alert kind="success">{save.message || give.message}</Alert>}
    </div>
  );
}

const FIELDS: Array<{ key: keyof PaymentDetails; label: string; hint?: string; placeholder?: string }> = [
  { key: "payeeName", label: "Pay to (name)", placeholder: "Your business name as on the bank account" },
  { key: "upiId", label: "UPI ID", placeholder: "yourname@okhdfcbank" },
  { key: "bankName", label: "Bank name" },
  { key: "accountNumber", label: "Account number" },
  { key: "ifsc", label: "IFSC" },
  { key: "phone", label: "Phone / WhatsApp for payment questions" },
];

export function PaymentDetailsForm({ initial }: { initial: PaymentDetails }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const { execute, pending, error, message } = useAction(adminSavePaymentDetails);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if ((await execute({ ...v }))?.ok) router.refresh();
      }}
    >
      <div className="grid gap-4 md:grid-cols-2">
        {FIELDS.map((f) => (
          <Field key={f.key} label={f.label} hint={f.hint}>
            <Input value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} placeholder={f.placeholder} maxLength={100} />
          </Field>
        ))}
      </div>
      <Field label="Note for customers" hint="For example: 'Add your company name in the payment remarks. We confirm within one working day.'">
        <Textarea rows={3} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} maxLength={1000} />
      </Field>
      {error && <Alert>{error}</Alert>}
      {message && <Alert kind="success">{message}</Alert>}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save payment details"}
        </Button>
      </div>
    </form>
  );
}
