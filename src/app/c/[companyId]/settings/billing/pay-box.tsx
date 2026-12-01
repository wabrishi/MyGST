"use client";

import { Smartphone, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAction } from "@/components/form-utils";
import { Alert, Button, Field, Input, Textarea } from "@/components/ui";
import type { PaymentDetails } from "@/lib/billing";
import { cancelPaymentRequest, sendPaymentRequest } from "./actions";

export type PayTarget = { kind: "PLAN"; cycle: "MONTHLY" | "YEARLY" } | { kind: "PLUGIN"; pluginId: string };

/** Where to pay (set by the platform admin) — UPI deep link on phones. */
export function HowToPay({ pay, amount, label }: { pay: PaymentDetails; amount: number; label: string }) {
  const upi = pay.upiId
    ? `upi://pay?${new URLSearchParams({ pa: pay.upiId, pn: pay.payeeName || "MyGSTBook", am: amount.toFixed(2), cu: "INR", tn: label.slice(0, 50) })}`
    : null;
  const configured = pay.upiId || pay.accountNumber || pay.phone || pay.note;
  if (!configured) return <Alert kind="info">Contact us to pay: our payment details aren&apos;t set up here yet.</Alert>;
  return (
    <div className="rounded-lg border border-border bg-surface-2 p-4 text-sm">
      <div className="mb-2 font-semibold">How to pay</div>
      <dl className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5">
        {pay.payeeName && <Row k="Pay to" v={pay.payeeName} />}
        {pay.upiId && <Row k="UPI ID" v={pay.upiId} mono />}
        {pay.bankName && <Row k="Bank" v={pay.bankName} />}
        {pay.accountNumber && <Row k="Account number" v={pay.accountNumber} mono />}
        {pay.ifsc && <Row k="IFSC" v={pay.ifsc} mono />}
        {pay.phone && <Row k="Questions" v={pay.phone} />}
        <Row k="Amount" v={`₹${amount.toLocaleString("en-IN", { minimumFractionDigits: 2 })} (incl. GST)`} />
      </dl>
      {pay.note && <p className="mt-3 whitespace-pre-line text-xs text-muted">{pay.note}</p>}
      {upi && (
        <a href={upi} className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline sm:hidden">
          <Smartphone size={14} /> Pay with a UPI app
        </a>
      )}
    </div>
  );
}

function Row({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <>
      <dt className="text-muted">{k}</dt>
      <dd className={mono ? "break-all font-mono" : "break-words"}>{v}</dd>
    </>
  );
}

/** Pay, then tell us the reference: creates the request a platform admin confirms. */
export function PayForm({ companyId, target, submitLabel = "I've paid: send for confirmation", onDone }: { companyId: string; target: PayTarget; submitLabel?: string; onDone?: () => void }) {
  const router = useRouter();
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const { execute, pending, error, message, fieldErrors } = useAction(sendPaymentRequest);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await execute(companyId, { ...target, reference, note });
        if (r?.ok) {
          setReference("");
          setNote("");
          router.refresh();
          onDone?.();
        }
      }}
    >
      <Field label="Payment reference" hint="The UPI transaction ID / UTR, or the bank reference, so we can find your payment." error={fieldErrors.reference}>
        <Input value={reference} onChange={(e) => setReference(e.target.value)} required minLength={4} maxLength={100} placeholder="e.g. 412345678901" />
      </Field>
      <Field label="Note (optional)">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} placeholder="Paid from Sharma Traders' HDFC account" />
      </Field>
      {error && !fieldErrors.reference && <Alert>{error}</Alert>}
      {message && <Alert kind="success">{message}</Alert>}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Sending…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}

export function CancelRequestButton({ companyId, id }: { companyId: string; id: string }) {
  const router = useRouter();
  const { execute, pending, error } = useAction(cancelPaymentRequest);
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={async () => {
          if (!confirm("Cancel this request? If you've paid, contact us instead.")) return;
          if ((await execute(companyId, id))?.ok) router.refresh();
        }}
      >
        <X size={13} /> Cancel
      </Button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </span>
  );
}

/** Monthly / Yearly choice + how to pay + the reference form. */
export function UpgradePanel({ companyId, pay, prices, gstRate, renewing }: { companyId: string; pay: PaymentDetails; prices: { MONTHLY: number; YEARLY: number }; gstRate: number; renewing: boolean }) {
  const [cycle, setCycle] = useState<"MONTHLY" | "YEARLY">("YEARLY");
  const price = prices[cycle];
  const total = Math.round(price * (100 + gstRate)) / 100;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {(["MONTHLY", "YEARLY"] as const).map((c) => (
          <label key={c} className={`flex cursor-pointer flex-col gap-1 rounded-lg border p-4 ${cycle === c ? "border-primary bg-primary/5" : "border-border"}`}>
            <span className="flex items-center gap-2 font-medium">
              <input type="radio" name="cycle" className="accent-primary" checked={cycle === c} onChange={() => setCycle(c)} />
              {c === "MONTHLY" ? "Monthly" : "Yearly"}
              {c === "YEARLY" && <span className="rounded-full bg-green-600/10 px-2 py-0.5 text-[11px] text-green-700">Save {Math.round((1 - prices.YEARLY / (prices.MONTHLY * 12)) * 100)}%</span>}
            </span>
            <span className="text-2xl font-semibold">
              ₹{c === "MONTHLY" ? prices.MONTHLY : Math.round(prices.YEARLY / 12)}
              <span className="text-sm font-normal text-muted">/month</span>
            </span>
            <span className="text-xs text-muted">{c === "MONTHLY" ? `₹${prices.MONTHLY} billed monthly` : `₹${prices.YEARLY} billed yearly`} + {gstRate}% GST</span>
          </label>
        ))}
      </div>
      <HowToPay pay={pay} amount={total} label={`MyGSTBook Business ${cycle === "MONTHLY" ? "monthly" : "yearly"}`} />
      <PayForm companyId={companyId} target={{ kind: "PLAN", cycle }} submitLabel={renewing ? "I've paid: renew my plan" : "I've paid: upgrade to Business"} />
    </div>
  );
}
