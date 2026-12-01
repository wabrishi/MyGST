"use client";

import { ShoppingCart } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui";
import type { PaymentDetails } from "@/lib/billing";
import { HowToPay, PayForm } from "../billing/pay-box";

export function BuyPlugin({ companyId, pluginId, name, total, gstRate, pay, disabled }: { companyId: string; pluginId: string; name: string; total: number; gstRate: number; pay: PaymentDetails; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button size="sm" disabled={disabled} onClick={() => setOpen(true)} title={disabled ? "Available on the Business plan" : undefined}>
        <ShoppingCart size={14} /> Buy
      </Button>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <HowToPay pay={pay} amount={total} label={`MyGSTBook plugin ${name}`} />
      <p className="text-xs text-muted">The amount includes {gstRate}% GST. It&apos;s a one-time payment: the plugin is yours for as long as you&apos;re on the Business plan.</p>
      <PayForm companyId={companyId} target={{ kind: "PLUGIN", pluginId }} onDone={() => setOpen(false)} />
      <div>
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Not now
        </Button>
      </div>
    </div>
  );
}
