"use client";

import { Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAction } from "@/components/form-utils";
import { Alert, Button, Field, Input, Select, Textarea } from "@/components/ui";
import { adminCountAudience, adminSendAnnouncement, type AnnouncementAudience } from "./actions";

type Kind = AnnouncementAudience["kind"];

export function AnnounceForm({ companies }: { companies: Array<{ id: string; name: string; gstin: string }> }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [url, setUrl] = useState("");
  const [inApp, setInApp] = useState(true);
  const [email, setEmail] = useState(false);
  const [kind, setKind] = useState<Kind>("ALL_USERS");
  const [companyId, setCompanyId] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [counted, setCounted] = useState<{ key: string; count: number } | null>(null);
  const send = useAction(adminSendAnnouncement);
  const counter = useAction(adminCountAudience);

  const audience: AnnouncementAudience =
    kind === "COMPANY" ? { kind, companyId } : kind === "USER" ? { kind, email: userEmail } : { kind };
  const ready = kind === "COMPANY" ? !!companyId : kind === "USER" ? /\S+@\S+\.\S+/.test(userEmail) : true;
  const audienceKey = JSON.stringify(audience);

  // The count belongs to the audience it was made for; a changed audience shows "Counting…" until recounted.
  const count = counted?.key === audienceKey ? counted.count : null;

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(async () => {
      const r = await counter.execute(JSON.parse(audienceKey) as AnnouncementAudience);
      if (r?.ok) setCounted({ key: audienceKey, count: r.data.count });
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audienceKey, ready]);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const who = count === null ? "this audience" : `${count} ${count === 1 ? "person" : "people"}`;
        if (!confirm(`Send "${title}" to ${who}${email ? " (including email)" : ""}? This can't be undone.`)) return;
        const r = await send.execute({ title, message, url, inApp, email, audience });
        if (r?.ok) {
          setTitle("");
          setMessage("");
          setUrl("");
          router.refresh();
        }
      }}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Send to">
          <Select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
            <option value="ALL_USERS">All users</option>
            <option value="OWNERS">All company owners</option>
            <option value="COMPANY">Everyone in one company</option>
            <option value="USER">One user</option>
          </Select>
        </Field>
        {kind === "COMPANY" && (
          <Field label="Company">
            <Select value={companyId} onChange={(e) => setCompanyId(e.target.value)} required>
              <option value="">Choose a company…</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.gstin ? ` (${c.gstin})` : ""}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {kind === "USER" && (
          <Field label="User's email">
            <Input type="email" value={userEmail} onChange={(e) => setUserEmail(e.target.value)} required placeholder="name@example.com" />
          </Field>
        )}
      </div>
      <p className="-mt-2 text-xs text-muted">
        {!ready ? "Choose who to send it to." : counter.pending || count === null ? "Counting…" : `Reaches ${count} ${count === 1 ? "person" : "people"}.`}
        {counter.error && <span className="text-red-600"> {counter.error}</span>}
      </p>
      <Field label="Title">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} maxLength={200} placeholder="Scheduled maintenance on Sunday" />
      </Field>
      <Field label="Message">
        <Textarea value={message} onChange={(e) => setMessage(e.target.value)} required minLength={3} maxLength={5000} rows={5} placeholder="MyGSTBook will be unavailable on Sunday from 2 to 3 AM while we upgrade our servers." />
      </Field>
      <Field label="Link (optional)" hint="A full link (https://…) or a page in the app (/…). The notification opens it.">
        <Input value={url} onChange={(e) => setUrl(e.target.value)} maxLength={500} placeholder="https://mygstbook.in/features" />
      </Field>
      <div className="flex flex-wrap items-center gap-6">
        <label className="inline-flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-primary" checked={inApp} onChange={(e) => setInApp(e.target.checked)} /> In app (the bell)
        </label>
        <label className="inline-flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-primary" checked={email} onChange={(e) => setEmail(e.target.checked)} /> Email
        </label>
      </div>
      {send.error && <Alert>{send.error}</Alert>}
      {send.message && <Alert kind="success">{send.message}</Alert>}
      <div>
        <Button type="submit" disabled={send.pending || !ready || (!inApp && !email)}>
          <Send size={15} /> {send.pending ? "Sending…" : "Send announcement"}
        </Button>
      </div>
    </form>
  );
}
