"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAction } from "@/components/form-utils";
import { Alert, Button } from "@/components/ui";
import { saveNotificationPrefs } from "./actions";

interface Choice {
  type: string;
  label: string;
  description: string;
  inAppAvailable: boolean;
  emailAvailable: boolean;
  inApp: boolean;
  email: boolean;
}

export function NotificationPrefsForm({ choices }: { choices: Choice[] }) {
  const router = useRouter();
  const [rows, setRows] = useState(choices);
  const { execute, pending, error, message } = useAction(saveNotificationPrefs);
  const set = (type: string, key: "inApp" | "email", v: boolean) => setRows((r) => r.map((c) => (c.type === type ? { ...c, [key]: v } : c)));

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if ((await execute(rows.map(({ type, inApp, email }) => ({ type, inApp, email }))))?.ok) router.refresh();
      }}
      className="flex flex-col gap-4"
    >
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wider text-muted">
              <th className="pb-2 font-semibold">Notification</th>
              <th className="w-20 pb-2 text-center font-semibold">In app</th>
              <th className="w-20 pb-2 text-center font-semibold">Email</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((c) => (
              <tr key={c.type}>
                <td className="py-2.5 pr-3">
                  <div className="font-medium">{c.label}</div>
                  <div className="text-xs text-muted">{c.description}</div>
                </td>
                <td className="text-center">
                  {c.inAppAvailable ? (
                    <input type="checkbox" aria-label={`${c.label}: in app`} checked={c.inApp} onChange={(e) => set(c.type, "inApp", e.target.checked)} className="h-4 w-4 accent-primary" />
                  ) : (
                    <span className="text-xs text-muted">—</span>
                  )}
                </td>
                <td className="text-center">
                  {c.emailAvailable ? (
                    <input type="checkbox" aria-label={`${c.label}: email`} checked={c.email} onChange={(e) => set(c.type, "email", e.target.checked)} className="h-4 w-4 accent-primary" />
                  ) : (
                    <span className="text-xs text-muted">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <Alert>{error}</Alert>}
      {message && <Alert kind="success">{message}</Alert>}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save notification settings"}
        </Button>
      </div>
    </form>
  );
}
