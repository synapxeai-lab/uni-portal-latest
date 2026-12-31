import { NotificationType, UserRole, UserStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";

/** Tells the sales team or admins about a lead; the link opens it (or the list). */
export async function notifyLead(recipientIds: (string | null)[], title: string, message: string, leadId?: number, link?: string) {
  const ids = [...new Set(recipientIds.filter((id) => id !== null))];
  if (ids.length) {
    await prisma.notification.createMany({
      data: ids.map((recipientId) => ({
        recipientId,
        type: NotificationType.LEAD_UPDATE,
        title,
        message,
        link: link ?? (leadId ? `/sales/leads/${leadId}` : "/sales/leads"),
      })),
    });
  }
}

export async function activeAdminIds(): Promise<string[]> {
  const admins = await prisma.user.findMany({ where: { role: UserRole.ADMIN, status: UserStatus.ACTIVE }, select: { id: true } });
  return admins.map((a) => a.id);
}
