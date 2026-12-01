"use client";

import { RotateCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "@/components/form-utils";
import { Badge, Button } from "@/components/ui";
import { adminRetryEmails } from "./actions";

const STATUS: Record<string, { label: string; color: "blue" | "green" | "red" | "gray" | "amber" }> = {
  NONE: { label: "No email", color: "gray" },
  PENDING: { label: "Queued", color: "amber" },
  SENDING: { label: "Sending", color: "blue" },
  SENT: { label: "Sent", color: "green" },
  FAILED: { label: "Failed", color: "red" },
};

export function EmailStatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? STATUS.NONE;
  return <Badge color={s.color}>{s.label}</Badge>;
}

export function RetryButton({ ids, label }: { ids: string[] | "failed"; label: string }) {
  const router = useRouter();
  const { execute, pending, error } = useAction(adminRetryEmails);
  return (
    <span className="inline-flex items-center gap-2">
      <Button variant="secondary" size="sm" disabled={pending} onClick={async () => (await execute(ids))?.ok && router.refresh()}>
        <RotateCw size={13} /> {label}
      </Button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </span>
  );
}
