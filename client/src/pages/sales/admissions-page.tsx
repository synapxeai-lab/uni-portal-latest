import { FileCheck2 } from "lucide-react";

import { QueryView } from "@/app/route-states";
import { StatusPill, TableEmpty } from "@/components/classic/classic";
import { PageContainer } from "@/components/page/page-container";
import { SectionHeader } from "@/components/page/section-header";
import { ListSkeleton } from "@/components/states/skeletons";
import { DateTimeText } from "@/components/ui/date-time-text";
import Link from "@/components/ui/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TableCard } from "@/features/academics/components/ui";
import { type AdmissionSummary, useSalesOptions, useSalesQuery } from "@/features/sales/api";
import { shortProgramme } from "@/features/sales/components/lead-display";
import { useRouter } from "@/lib/navigation";

/** Forms families sent in (oldest first), and those sent back to them for corrections. Admins only. */
export default function AdmissionsPage() {
  const router = useRouter();
  const { programmes } = useSalesOptions();
  const query = useSalesQuery<{ admissions: AdmissionSummary[] }>("/admissions");
  return (
    <PageContainer className="gap-4">
      <SectionHeader
        title="Admission Forms"
        description="Check each form, then admit the student or send it back for corrections."
        breadcrumbs={[{ label: "Admission Forms" }]}
        breadcrumbsHomeHref="/sales"
      />
      <QueryView query={query} loading={<ListSkeleton rows={5} />}>
        {({ admissions }) => {
          const rows = [...admissions].sort((a, b) => Number(b.status === "SUBMITTED") - Number(a.status === "SUBMITTED"));
          return (
            <TableCard>
              {rows.length === 0 ? (
                <TableEmpty icon={FileCheck2}>No forms to review. They appear here when a family submits one.</TableEmpty>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Student</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Programme</TableHead>
                      <TableHead>Submitted</TableHead>
                      <TableHead>Documents</TableHead>
                      <TableHead>Lead owner</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map(({ lead, ...form }) => {
                      const programme = programmes.find((p) => p.key === lead.programme)?.label;
                      return (
                        <TableRow key={lead.id} className="cursor-pointer" onClick={() => router.push(`/sales/admissions/${lead.id}`)}>
                          <TableCell>
                            <Link
                              href={`/sales/admissions/${lead.id}`}
                              onClick={(e) => e.stopPropagation()}
                              className="font-semibold hover:text-primary hover:underline"
                            >
                              {lead.studentName}
                            </Link>
                            <div className="text-[0.8rem] text-muted-foreground">{lead.phone}</div>
                          </TableCell>
                          <TableCell>
                            {form.status === "SUBMITTED" ? <StatusPill tone="warning">To review</StatusPill> : <StatusPill tone="muted">Sent back</StatusPill>}
                          </TableCell>
                          <TableCell className="min-w-[150px] !whitespace-normal">{programme ? shortProgramme(programme) : "—"}</TableCell>
                          <TableCell>{form.submittedAt ? <DateTimeText value={form.submittedAt} /> : "—"}</TableCell>
                          <TableCell>{form.documents}</TableCell>
                          <TableCell>{lead.owner?.name ?? "—"}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </TableCard>
          );
        }}
      </QueryView>
    </PageContainer>
  );
}
