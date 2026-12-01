"use client";

import { Mail, Pencil, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAction } from "@/components/form-utils";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, Select, Textarea } from "@/components/ui";
import { adminResetNotificationType, adminSaveGlobalSwitches, adminSaveNotificationType } from "./actions";

function Toggle({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" className="h-4 w-4 accent-primary" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export function GlobalSwitchesForm({ initial }: { initial: { inApp: boolean; email: boolean } }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const { execute, pending, error, message } = useAction(adminSaveGlobalSwitches);
  const changed = v.inApp !== initial.inApp || v.email !== initial.email;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-6">
        <Toggle label="In-app notifications (the bell)" checked={v.inApp} onChange={(inApp) => setV({ ...v, inApp })} />
        <Toggle label="Email notifications" checked={v.email} onChange={(email) => setV({ ...v, email })} />
        <Button size="sm" disabled={pending || !changed} onClick={async () => (await execute(v))?.ok && router.refresh()}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
      {(!initial.inApp || !initial.email) && (
        <Alert kind="warning">
          {!initial.inApp && !initial.email ? "All notifications are paused." : !initial.inApp ? "In-app notifications are paused for everyone." : "Email notifications are paused for everyone."}
        </Alert>
      )}
      {error && <Alert>{error}</Alert>}
      {message && <Alert kind="success">{message}</Alert>}
    </div>
  );
}

export interface TypeRow {
  key: string;
  group: string;
  label: string;
  description: string;
  who: string;
  vars: Array<{ name: string; help: string }>;
  defaults: { title: string; body: string };
  emailTemplate: string;
  perMessage: boolean;
  inApp: boolean;
  email: boolean;
  audience: "OWNERS" | "ACCESS";
  userCanMute: boolean;
  title: string;
  body: string;
  edited: boolean;
}

export function TypeSettings({ rows }: { rows: TypeRow[] }) {
  const groups = [...new Set(rows.map((r) => r.group))];
  return (
    <>
      {groups.map((g) => (
        <Card key={g}>
          <CardHeader title={g} />
          <div className="divide-y divide-border border-t border-border">
            {rows
              .filter((r) => r.group === g)
              .map((r) => (r.perMessage ? <PerMessageRow key={r.key} row={r} /> : <TypeRowForm key={r.key} row={r} />))}
          </div>
        </Card>
      ))}
    </>
  );
}

function PerMessageRow({ row }: { row: TypeRow }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
      <div className="min-w-0">
        <div className="font-medium">{row.label}</div>
        <div className="text-[13px] text-muted">{row.description}</div>
      </div>
      <div className="flex items-center gap-3 text-sm">
        <Link href="/admin/notifications?tab=announce" className="text-primary hover:underline">
          Send one
        </Link>
        <Link href={`/admin/emails/${row.emailTemplate}`} className="inline-flex items-center gap-1 text-primary hover:underline">
          <Mail size={14} /> Email template
        </Link>
      </div>
    </div>
  );
}

function TypeRowForm({ row }: { row: TypeRow }) {
  const router = useRouter();
  const [v, setV] = useState({ inApp: row.inApp, email: row.email, audience: row.audience, userCanMute: row.userCanMute, title: row.title, body: row.body });
  const [editing, setEditing] = useState(false);
  const save = useAction(adminSaveNotificationType);
  const reset = useAction(adminResetNotificationType);
  const dirty = JSON.stringify(v) !== JSON.stringify({ inApp: row.inApp, email: row.email, audience: row.audience, userCanMute: row.userCanMute, title: row.title, body: row.body });
  const off = !v.inApp && !v.email;

  return (
    <div className="flex flex-col gap-3 px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-xl">
          <div className="flex items-center gap-2 font-medium">
            {row.label}
            {off ? <Badge color="gray">Off</Badge> : row.edited && <Badge color="blue">Customised</Badge>}
          </div>
          <div className="text-[13px] text-muted">{row.description}</div>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Toggle label="In app" checked={v.inApp} onChange={(inApp) => setV({ ...v, inApp })} />
          <Toggle label="Email" checked={v.email} onChange={(email) => setV({ ...v, email })} />
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Who gets it" hint={v.audience === "ACCESS" ? row.who : "Company owners only"}>
          <Select value={v.audience} onChange={(e) => setV({ ...v, audience: e.target.value as "OWNERS" | "ACCESS" })} className="w-56">
            <option value="ACCESS">Everyone with access</option>
            <option value="OWNERS">Owners only</option>
          </Select>
        </Field>
        <div className="pb-2">
          <Toggle label="Users may turn this off" checked={v.userCanMute} onChange={(userCanMute) => setV({ ...v, userCanMute })} />
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2 pb-1">
          <Button variant="ghost" size="sm" onClick={() => setEditing((e) => !e)}>
            <Pencil size={13} /> {editing ? "Hide text" : "Edit text"}
          </Button>
          <Link href={`/admin/emails/${row.emailTemplate}`} className="inline-flex h-8 items-center gap-1 px-2 text-xs font-medium text-primary hover:underline">
            <Mail size={13} /> Email template
          </Link>
          {row.edited && (
            <Button
              variant="ghost"
              size="sm"
              disabled={reset.pending}
              onClick={async () => {
                if (!confirm(`Reset "${row.label}" to the default settings and text?`)) return;
                if ((await reset.execute(row.key))?.ok) router.refresh();
              }}
            >
              <RotateCcw size={13} /> Reset
            </Button>
          )}
          <Button size="sm" disabled={!dirty || save.pending} onClick={async () => (await save.execute(row.key, v))?.ok && router.refresh()}>
            {save.pending ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
      {editing && (
        <div className="grid gap-3 rounded-lg border border-border bg-surface-2 p-4 md:grid-cols-[minmax(0,1fr)_16rem]">
          <div className="flex flex-col gap-3">
            <Field label="In-app title">
              <Input value={v.title} maxLength={200} onChange={(e) => setV({ ...v, title: e.target.value })} />
            </Field>
            <Field label="In-app message">
              <Textarea value={v.body} rows={3} maxLength={2000} onChange={(e) => setV({ ...v, body: e.target.value })} />
            </Field>
            {(v.title !== row.defaults.title || v.body !== row.defaults.body) && (
              <button type="button" className="self-start text-xs text-primary hover:underline" onClick={() => setV({ ...v, title: row.defaults.title, body: row.defaults.body })}>
                Use the default text
              </button>
            )}
          </div>
          <div className="text-xs">
            <div className="mb-1.5 font-semibold text-muted">Variables</div>
            <ul className="flex flex-col gap-1">
              {row.vars.map((x) => (
                <li key={x.name}>
                  <code className="rounded bg-subtle px-1">{`{{${x.name}}}`}</code> <span className="text-muted">{x.help}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-muted">
              <code>{"{{#if name}}…{{/if}}"}</code> shows a part only when the value isn&apos;t empty. The email&apos;s wording is edited in its email template.
            </p>
          </div>
        </div>
      )}
      {(save.error || reset.error) && <Alert>{save.error || reset.error}</Alert>}
      {(save.message || reset.message) && <Alert kind="success">{save.message || reset.message}</Alert>}
    </div>
  );
}
