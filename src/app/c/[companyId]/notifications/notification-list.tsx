"use client";

import { CheckCheck, Megaphone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { timeAgo, type BellItem } from "@/components/notification-bell";
import { Button, cn } from "@/components/ui";
import { markNotificationsRead } from "@/lib/notification-actions";

export function NotificationList({ companyId, items }: { companyId: string | null; items: BellItem[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const mark = (ids: string[] | "all") =>
    start(async () => {
      await markNotificationsRead(ids, companyId);
      router.refresh();
    });
  const anyUnread = items.some((n) => !n.readAt);

  return (
    <div>
      {anyUnread && (
        <div className="flex justify-end border-b border-border px-4 py-2">
          <Button variant="ghost" size="sm" disabled={pending} onClick={() => mark("all")}>
            <CheckCheck size={14} /> Mark all read
          </Button>
        </div>
      )}
      <ul className="divide-y divide-border">
        {items.map((n) => (
          <li key={n.id} className={cn("flex gap-3 px-4 py-3", !n.readAt && "bg-primary/5")}>
            <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-primary")} aria-hidden />
            <div className="min-w-0 flex-1">
              <div className={cn("flex items-center gap-1.5 text-sm", !n.readAt && "font-semibold")}>
                {n.type === "announcement" && <Megaphone size={14} className="shrink-0 text-amber-600" />}
                {n.url ? (
                  <Link href={n.url} className="hover:underline" onClick={() => !n.readAt && mark([n.id])}>
                    {n.title}
                  </Link>
                ) : (
                  n.title
                )}
              </div>
              <p className="mt-0.5 whitespace-pre-line text-[13px] text-muted">{n.body}</p>
              <div className="mt-1 text-[11px] text-muted/80">{timeAgo(n.createdAt)}</div>
            </div>
            {!n.readAt && (
              <button type="button" disabled={pending} onClick={() => mark([n.id])} className="self-start text-xs text-primary hover:underline">
                Mark read
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
