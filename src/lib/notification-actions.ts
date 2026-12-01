"use server";

import { revalidatePath } from "next/cache";
import { getSessionUser } from "./auth";
import { db } from "./db";
import { inboxWhere } from "./notify";

/** Marks some (or, with "all", every) in-app notification of the signed-in user as read. */
export async function markNotificationsRead(ids: string[] | "all", companyId: string | null) {
  const user = await getSessionUser();
  if (!user) return { ok: false as const };
  await db.notification.updateMany({
    where: { ...inboxWhere(user.id, companyId), readAt: null, ...(ids !== "all" && { id: { in: ids.slice(0, 200) } }) },
    data: { readAt: new Date() },
  });
  if (companyId) revalidatePath(`/c/${companyId}/notifications`);
  return { ok: true as const };
}
