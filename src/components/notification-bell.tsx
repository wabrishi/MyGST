"use client";

import { Bell, CheckCheck, Megaphone } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/components/ui";
import { markNotificationsRead } from "@/lib/notification-actions";

export interface BellItem {
  id: string;
  type: string;
  title: string;
  body: string;
  url: string | null;
  readAt: string | Date | null;
  createdAt: string | Date;
}

/** "just now", "5 min ago", "3 h ago", "2 d ago", else the date. */
export function timeAgo(at: string | Date, now = Date.now()) {
  const s = Math.max(0, Math.round((now - new Date(at).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/** Top-bar bell: unread badge and the latest notifications. Refreshes every minute and on focus. */
export function NotificationBell({
  companyId,
  initialUnread,
  initialItems,
  allHref,
}: {
  companyId: string | null;
  initialUnread: number;
  initialItems: BellItem[];
  allHref?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(initialUnread);
  const [items, setItems] = useState(initialItems);
  const [lastPath, setLastPath] = useState(pathname);
  const ref = useRef<HTMLDivElement>(null);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/notifications${companyId ? `?companyId=${encodeURIComponent(companyId)}` : ""}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { unread: number; items: BellItem[] };
      setUnread(data.unread);
      setItems(data.items);
    } catch {
      // Offline or signed out: keep what we have.
    }
  }, [companyId]);

  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === "visible" && refresh(), 60_000);
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const markRead = async (ids: string[] | "all") => {
    const now = new Date().toISOString();
    setItems((list) => list.map((n) => (ids === "all" || ids.includes(n.id) ? { ...n, readAt: n.readAt ?? now } : n)));
    setUnread((u) => (ids === "all" ? 0 : Math.max(0, u - items.filter((n) => ids.includes(n.id) && !n.readAt).length)));
    await markNotificationsRead(ids, companyId).catch(() => null);
    router.refresh();
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => {
          setOpen((o) => !o);
          if (!open) refresh();
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        className="relative inline-flex h-8 w-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-subtle hover:text-foreground"
      >
        <Bell size={17} />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-none text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div role="dialog" aria-label="Notifications" className="absolute right-0 top-full z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-border bg-surface shadow-pop">
          <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5">
            <span className="text-sm font-semibold">Notifications</span>
            {unread > 0 && (
              <button type="button" onClick={() => markRead("all")} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                <CheckCheck size={13} /> Mark all read
              </button>
            )}
          </div>
          <div className="max-h-[60vh] overflow-y-auto py-1">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-[13px] text-muted">You&apos;re all caught up.</div>
            ) : (
              items.map((n) => {
                const content = (
                  <>
                    <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-primary")} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className={cn("flex items-center gap-1.5 text-[13px] leading-snug", !n.readAt && "font-semibold")}>
                        {n.type === "announcement" && <Megaphone size={13} className="shrink-0 text-amber-600" />}
                        <span className="line-clamp-2">{n.title}</span>
                      </span>
                      <span className="mt-0.5 line-clamp-2 block text-xs text-muted">{n.body}</span>
                      <span className="mt-1 block text-[11px] text-muted/80">{timeAgo(n.createdAt)}</span>
                    </span>
                  </>
                );
                const cls = "flex w-full gap-2.5 px-3.5 py-2.5 text-left hover:bg-subtle";
                return n.url ? (
                  <Link key={n.id} href={n.url} className={cls} onClick={() => !n.readAt && markRead([n.id])}>
                    {content}
                  </Link>
                ) : (
                  <button key={n.id} type="button" className={cls} onClick={() => !n.readAt && markRead([n.id])}>
                    {content}
                  </button>
                );
              })
            )}
          </div>
          {allHref && (
            <div className="border-t border-border px-3.5 py-2 text-center">
              <Link href={allHref} className="text-xs font-medium text-primary hover:underline">
                See all notifications
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
