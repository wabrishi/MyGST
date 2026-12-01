import { Bell } from "lucide-react";
import { Card, Empty, FilterPills, PageHeader } from "@/components/ui";
import { Pager, pageFrom } from "@/components/pager";
import { db } from "@/lib/db";
import { inboxWhere } from "@/lib/notify";
import { requireCompany } from "@/lib/tenant";
import { NotificationList } from "./notification-list";

export const metadata = { title: "Notifications" };

const SIZE = 30;

/** Everything the bell has shown this user in this company, plus announcements. */
export default async function NotificationsPage({ params, searchParams }: PageProps<"/c/[companyId]/notifications">) {
  const { companyId } = await params;
  const sp = await searchParams;
  const ctx = await requireCompany(companyId);
  const unreadOnly = sp.filter === "unread";
  const page = pageFrom(sp);
  const where = { ...inboxWhere(ctx.user.id, ctx.companyId), ...(unreadOnly && { readAt: null }) };
  const rows = await db.notification.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * SIZE,
    take: SIZE + 1,
    select: { id: true, type: true, title: true, body: true, url: true, readAt: true, createdAt: true },
  });
  const base = `/c/${ctx.companyId}/notifications`;

  return (
    <>
      <PageHeader title="Notifications" subtitle="Updates from businesses you trade with, reminders and announcements. Change what you get in My profile." />
      <div className="mb-3">
        <FilterPills
          active={unreadOnly ? "unread" : ""}
          items={[
            { value: "", label: "All", href: base },
            { value: "unread", label: "Unread", href: `${base}?filter=unread` },
          ]}
        />
      </div>
      <Card>
        {rows.length === 0 ? (
          <Empty icon={Bell} title={unreadOnly ? "No unread notifications" : "No notifications yet"}>
            Documents other businesses send you, their replies to yours, due-date reminders and announcements appear here.
          </Empty>
        ) : (
          <NotificationList companyId={ctx.companyId} items={rows.slice(0, SIZE)} />
        )}
        <Pager page={page} hasMore={rows.length > SIZE} basePath={base} searchParams={sp} />
      </Card>
    </>
  );
}
