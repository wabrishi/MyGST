import { getSessionUser } from "@/lib/auth";
import { latestNotifications, unreadCount } from "@/lib/notify";

/** The bell's refresh: unread count and the latest in-app notifications of the signed-in user. */
export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const companyId = new URL(request.url).searchParams.get("companyId") || null;
  const [unread, items] = await Promise.all([unreadCount(user.id, companyId), latestNotifications(user.id, companyId)]);
  return Response.json({ unread, items }, { headers: { "Cache-Control": "no-store" } });
}
