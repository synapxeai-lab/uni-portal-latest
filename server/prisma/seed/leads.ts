import { addDays, dayToDate, instituteToday, startOfMonth } from "@portal/shared/sales/dates";
import { LEAD_STAGE_LABELS, phoneKey } from "@portal/shared/sales/leads";

import type { LeadSource, LeadStage, PrismaClient } from "@/generated/prisma/client";

/** Sample leads for the two Sales accounts: [name, contact, relationship, source, stage, days since the enquiry, days to the follow-up, lost reason]. */
const LEADS: [string, string, string, LeadSource, LeadStage, number, number | null, string?][] = [
  ["Hamza Sheraz", "Sheraz Ahmed", "Father", "WHATSAPP", "NEW", 0, 1],
  ["Areesha Noor", "Noor Fatima", "Mother", "FACEBOOK", "NEW", 1, 0],
  ["Danish Mehmood", "Danish Mehmood", "Self", "WALK_IN", "CONTACTED", 3, -1],
  ["Iqra Shahid", "Shahid Iqbal", "Father", "PHONE", "CONTACTED", 6, 2],
  ["Saad Rafiq", "Rafiq Butt", "Father", "REFERRAL", "VISITED", 9, 0],
  ["Laiba Yousaf", "Laiba Yousaf", "Self", "INSTAGRAM", "VISITED", 13, 4],
  ["Talha Nadeem", "Nadeem Akhtar", "Father", "WEBSITE", "CONTACTED", 20, -3],
  ["Mehwish Kamal", "Kamal Din", "Father", "EVENT", "LOST", 24, null, "Fees too high"],
  ["Bilal Zafar", "Zafar Ali", "Brother", "FACEBOOK", "LOST", 35, null, "Chose another institute"],
  ["Rabia Aftab", "Rabia Aftab", "Self", "WALK_IN", "NEW", 41, null],
];

export async function seedLeads(prisma: PrismaClient): Promise<number> {
  const team = await prisma.user.findMany({
    where: { role: "SALES", email: { in: ["umer.sales@eithm.edu.pk", "nida.sales@eithm.edu.pk"] } },
    orderBy: { email: "desc" },
  });
  // Only once: people change and delete sample leads while trying things out.
  if (team.length === 0 || (await prisma.lead.count())) {
    return 0;
  }
  const programme = (await prisma.programmeCategory.findFirst({ orderBy: { position: "asc" } }))?.key ?? null;
  const today = instituteToday();
  for (const [i, [studentName, contactName, contactRelationship, source, stage, age, followUp, lostReason]] of LEADS.entries()) {
    const owner = team[i % team.length];
    const phone = `0300-55501${String(i).padStart(2, "0")}`;
    await prisma.lead.create({
      data: {
        studentName,
        contactName,
        contactRelationship,
        phone,
        phoneKey: phoneKey(phone),
        source,
        stage,
        programme,
        enquiredOn: dayToDate(addDays(today, -age)),
        nextFollowUpOn: followUp === null ? null : dayToDate(addDays(today, followUp)),
        lostReason,
        lostOn: stage === "LOST" ? dayToDate(addDays(today, -Math.floor(age / 2))) : null,
        ownerId: owner.id,
        activities: {
          create: [
            { type: "STAGE", toStage: "NEW", text: "Lead added", authorName: owner.name },
            ...(stage === "NEW" ? [] : [{ type: "STAGE" as const, toStage: stage, text: `New → ${LEAD_STAGE_LABELS[stage]}`, authorName: owner.name }]),
          ],
        },
      },
    });
  }
  const month = dayToDate(startOfMonth(today));
  for (const { id: userId } of team) {
    await prisma.salesTarget.upsert({ where: { userId_month: { userId, month } }, update: {}, create: { userId, month, target: 5 } });
  }
  return LEADS.length;
}
