import { useState } from "react";
import { useParams } from "react-router";
import { Layers, Pencil, Plus, Trash2 } from "lucide-react";

import { formatDuration, PROGRAM_TYPE_LABELS } from "@portal/shared/academics/programs";

import { PageContainer } from "@/components/page/page-container";
import { SectionHeader } from "@/components/page/section-header";
import { EmptyState } from "@/components/states/empty-state";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import Link from "@/components/ui/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminLoading } from "@/app/layouts";
import { QueryView } from "@/app/route-states";
import { NotFoundPage } from "@/app/not-found-page";
import { universityAction, useDepartments, useProgrammeCategories } from "@/features/academics/api";
import { ProgramDialog } from "@/features/academics/components/structure-dialogs";
import { batchDatesLabel, mainBatch } from "@/features/academics/components/program-batches";
import { ColourTile, formatRs, ordinal, runAction, TableCard } from "@/features/academics/components/ui";
import type { Department } from "@/features/academics/types";
import { useRouter } from "@/lib/navigation";

const notSet = <span className="text-muted-foreground">Not set</span>;

/** Its running batch, or else the next or last one. */
function BatchCell({ batches }: { batches: Department["batches"] }) {
  const batch = mainBatch(batches);
  if (!batch) return <span className="text-muted-foreground">None yet</span>;
  return (
    <span className="flex min-w-28 flex-col whitespace-normal">
      <span className="whitespace-nowrap">
        {batch.name}
        {batches.length > 1 ? <span className="text-xs text-muted-foreground"> +{batches.length - 1}</span> : null}
      </span>
      <span className="text-xs text-muted-foreground">{batchDatesLabel(batch)}</span>
    </span>
  );
}

/** One main programme's programs (awards, certificates and diplomas), in semester order. */
export default function ProgrammePage() {
  const { slug = "" } = useParams();
  const router = useRouter();
  const categoriesQuery = useProgrammeCategories();
  const category = categoriesQuery.data?.categories.find((c) => c.slug === slug);
  const departmentsQuery = useDepartments(category ? { category: category.key } : {});
  const [editing, setEditing] = useState<Department | "new" | null>(null);
  const [deleting, setDeleting] = useState<Department | null>(null);
  const [pending, setPending] = useState(false);

  if (categoriesQuery.data && !category) {
    return <NotFoundPage />;
  }

  return (
    <QueryView query={departmentsQuery} loading={<AdminLoading />}>
      {({ departments }) => {
        const diplomas = departments.filter((d) => d.category === category?.key);
        return (
          <PageContainer>
            <SectionHeader
              title={category?.label ?? "Programme"}
              description={category?.description}
              breadcrumbs={[{ label: "Programmes", href: "/admin/programmes" }, { label: category?.label ?? "" }]}
              actions={
                <Button onClick={() => setEditing("new")}>
                  <Plus /> Add program
                </Button>
              }
            />

            {diplomas.length === 0 ? (
              <EmptyState
                icon={Layers}
                title="No programs yet"
                description="Add the first award, certificate or diploma, then its courses."
              />
            ) : (
              <TableCard>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Program</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Batch</TableHead>
                      <TableHead className="text-right">Courses</TableHead>
                      <TableHead className="text-right">Fee</TableHead>
                      <TableHead className="text-right">Students</TableHead>
                      <TableHead className="w-0" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {diplomas.map((diploma) => (
                      <TableRow key={diploma.id}>
                        <TableCell>
                          <Link href={`/admin/diplomas/${diploma.id}`} className="flex min-w-48 items-center gap-3 whitespace-normal">
                            <ColourTile color={diploma.color} bg={diploma.bg} className="h-8 w-8 shrink-0 text-xs font-bold">
                              {diploma.code.slice(0, 3)}
                            </ColourTile>
                            <span className="flex flex-col">
                              <span className="font-semibold text-foreground">{diploma.name}</span>
                              <span className="text-xs text-muted-foreground">
                                {diploma.code} · {ordinal(diploma.semester)} semester
                              </span>
                            </span>
                          </Link>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <span className="flex flex-col">
                            <span>{diploma.type ? PROGRAM_TYPE_LABELS[diploma.type] : notSet}</span>
                            {diploma.durationCount && diploma.durationUnit ? (
                              <span className="text-xs text-muted-foreground">{formatDuration(diploma.durationCount, diploma.durationUnit)}</span>
                            ) : null}
                          </span>
                        </TableCell>
                        <TableCell>
                          <BatchCell batches={diploma.batches} />
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{diploma.courses.length}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {diploma.discountRate > 0 ? (
                            <span className="flex flex-col">
                              <span>{formatRs(diploma.netFee)}</span>
                              <span className="text-xs text-muted-foreground line-through">{formatRs(diploma.fee)}</span>
                            </span>
                          ) : (
                            formatRs(diploma.fee)
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{diploma.studentsCount}</TableCell>
                        <TableCell>
                          <div className="flex gap-1">
                            <Button variant="ghost" size="icon" aria-label={`Edit ${diploma.name}`} onClick={() => setEditing(diploma)}>
                              <Pencil />
                            </Button>
                            <Button variant="ghost" size="icon" aria-label={`Delete ${diploma.name}`} onClick={() => setDeleting(diploma)}>
                              <Trash2 />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableCard>
            )}

            <ProgramDialog
              open={editing !== null}
              onOpenChange={(open) => !open && setEditing(null)}
              department={editing === "new" || editing === null ? undefined : editing}
              categories={categoriesQuery.data?.categories ?? []}
              defaultCategory={category?.key}
              onSaved={(data) => {
                // A new program has no courses yet: open the page where they're added.
                const id = (data as { department?: { id: number } } | undefined)?.department?.id;
                if (editing === "new" && id) router.push(`/admin/diplomas/${id}/courses`);
              }}
            />
            <ConfirmDialog
              open={deleting !== null}
              onOpenChange={(open) => !open && setDeleting(null)}
              title="Delete program?"
              description={
                deleting
                  ? `Delete ${deleting.name}? Its courses, sections and their registrations are deleted too.`
                  : ""
              }
              confirmLabel="Delete"
              destructive
              pending={pending}
              onConfirm={async () => {
                if (!deleting) return;
                setPending(true);
                await runAction(universityAction("delete", `/departments/${deleting.id}`));
                setPending(false);
                setDeleting(null);
              }}
            />
          </PageContainer>
        );
      }}
    </QueryView>
  );
}
