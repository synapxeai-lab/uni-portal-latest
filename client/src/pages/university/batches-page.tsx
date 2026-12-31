import { useState } from "react";
import { CalendarRange, ChevronRight, Layers, LayoutList, Pencil, Plus, Trash2, Users } from "lucide-react";

import { BATCH_STATUS_LABELS, type BatchStatus, batchStatus } from "@portal/shared/academics/programs";

import { FilterPills } from "@/components/classic/classic";
import { PageContainer } from "@/components/page/page-container";
import { SectionHeader } from "@/components/page/section-header";
import { EmptyState } from "@/components/states/empty-state";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import Link from "@/components/ui/link";
import { Select } from "@/components/ui/select";
import { AdminLoading } from "@/app/layouts";
import { QueryView } from "@/app/route-states";
import { universityAction, useBatches, useDepartments, useProgramBatches } from "@/features/academics/api";
import { ProgramBatchList } from "@/features/academics/components/program-batches";
import { AddProgramBatchDialog, BatchDialog } from "@/features/academics/components/structure-dialogs";
import { runAction } from "@/features/academics/components/ui";
import type { BatchCounts, BatchDetail, ProgramBatchRow } from "@/features/academics/types";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const NO_COUNTS: BatchCounts = { sections: 0, diplomas: 0, students: 0 };

function Stat({ icon: Icon, label }: { icon: typeof Users; label: string }) {
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap">
      <Icon className="size-4 shrink-0" aria-hidden />
      {label}
    </span>
  );
}

/** One batch: its intake year, name and counts, opening the batch; Edit and Delete beside it. */
function BatchRow({
  batch,
  counts,
  onEdit,
  onDelete,
}: {
  batch: BatchDetail;
  counts: BatchCounts;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const href = `/admin/batches/${encodeURIComponent(batch.name)}`;
  // "Batch 2026" already says its year; a named batch shows it underneath.
  const showYear = batch.year !== null && batch.name !== String(batch.year);
  return (
    <Card className="flex flex-col gap-3 p-4 transition-colors hover:border-gold md:flex-row md:items-center md:gap-4 md:px-5">
      <Link href={href} className="flex min-w-0 flex-1 flex-col gap-3 md:flex-row md:items-center md:gap-4">
        <span className="flex min-w-0 flex-1 items-center gap-4">
          <span className="shrink-0 rounded-md bg-gold-soft px-3 py-1.5 font-heading text-sm font-extrabold tabular-nums text-foreground">
            {batch.year ?? "—"}
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-heading text-base font-bold">Batch {batch.name}</span>
            {showYear ? <span className="text-sm text-muted-foreground">Batch year {batch.year}</span> : null}
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted-foreground">
          <Stat icon={LayoutList} label={plural(counts.sections, "section")} />
          <Stat icon={Layers} label={plural(counts.diplomas, "program")} />
          <Stat icon={Users} label={plural(counts.students, "student")} />
          <ChevronRight className="hidden size-4 md:block" aria-hidden />
        </span>
      </Link>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          className="border-gold/40 bg-gold-soft text-foreground hover:bg-gold-soft hover:brightness-95"
          onClick={onEdit}
        >
          <Pencil /> Edit
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="border-destructive-border bg-destructive-soft text-destructive hover:border-destructive hover:bg-destructive-soft hover:text-destructive"
          disabled={counts.students > 0}
          title={counts.students > 0 ? `Move or remove its ${plural(counts.students, "student")} first` : undefined}
          onClick={onDelete}
        >
          <Trash2 /> Delete
        </Button>
      </div>
    </Card>
  );
}

type StatusFilter = BatchStatus | "";

/** Every program's batches, then the older yearly ones that all programs share. */
export default function BatchesPage() {
  const query = useProgramBatches();
  const departments = useDepartments().data?.departments ?? [];
  const [adding, setAdding] = useState(false);
  const [programId, setProgramId] = useState("");
  const [status, setStatus] = useState<StatusFilter>("");

  return (
    <QueryView query={query} loading={<AdminLoading />}>
      {({ batches }) => {
        const ofProgram = programId ? batches.filter((b) => b.department.id === Number(programId)) : batches;
        const statusOf = (b: ProgramBatchRow) => batchStatus(b.startsOn, b.endsOn);
        const visible = status ? ofProgram.filter((b) => statusOf(b) === status) : ofProgram;
        return (
          <PageContainer>
            <SectionHeader
              title="Batches"
              description="Each time a program is offered it gets a new batch, with its own code and dates."
              breadcrumbs={[{ label: "Batches" }]}
              actions={
                <Button onClick={() => setAdding(true)}>
                  <Plus /> Add batch
                </Button>
              }
            />
            <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
              <Select
                aria-label="Program"
                value={programId}
                onChange={(e) => setProgramId(e.target.value)}
                className="w-full sm:w-80"
              >
                <option value="">All programs</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} - {d.name}
                  </option>
                ))}
              </Select>
              <FilterPills<StatusFilter>
                label="Status"
                value={status}
                onChange={setStatus}
                options={[
                  { value: "", label: "All", count: ofProgram.length },
                  ...(["RUNNING", "UPCOMING", "FINISHED"] as const).map((s) => ({
                    value: s,
                    label: BATCH_STATUS_LABELS[s],
                    count: ofProgram.filter((b) => statusOf(b) === s).length,
                  })),
                ]}
              />
            </div>
            {visible.length === 0 ? (
              <EmptyState
                icon={CalendarRange}
                title={batches.length === 0 ? "No program has a batch yet" : "No batches match"}
                description={batches.length === 0 ? "Add one to offer a program." : undefined}
              />
            ) : (
              <ProgramBatchList batches={visible} />
            )}
            <SharedBatches />
            <AddProgramBatchDialog
              open={adding}
              onOpenChange={setAdding}
              programs={departments}
              programId={programId ? Number(programId) : undefined}
            />
          </PageContainer>
        );
      }}
    </QueryView>
  );
}

/** The yearly batches that every program shares; today's students are in these. */
function SharedBatches() {
  const query = useBatches();
  const [editing, setEditing] = useState<BatchDetail | null>(null);
  const [deleting, setDeleting] = useState<BatchDetail | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <QueryView query={query} loading={null}>
      {({ details, counts }) =>
        details.length === 0 ? null : (
          <section className="mt-4 flex flex-col gap-3">
            <div>
              <h2 className="font-heading text-base font-bold">Shared yearly batches</h2>
              <p className="text-sm text-muted-foreground">Used by every program. New students join a program's own batch instead.</p>
            </div>
            <div className="flex flex-col gap-3">
              {details.map((batch) => (
                <BatchRow
                  key={batch.name}
                  batch={batch}
                  counts={counts[batch.name] ?? NO_COUNTS}
                  onEdit={() => setEditing(batch)}
                  onDelete={() => setDeleting(batch)}
                />
              ))}
            </div>
            <BatchDialog
              open={editing !== null}
              onOpenChange={(open) => !open && setEditing(null)}
              batch={editing ?? undefined}
            />
            <ConfirmDialog
              open={deleting !== null}
              onOpenChange={(open) => !open && setDeleting(null)}
              title={`Delete batch ${deleting?.name}?`}
              description="Its sections and their course offerings are deleted. A batch that still has students can't be deleted."
              confirmLabel="Delete"
              destructive
              pending={pending}
              onConfirm={async () => {
                if (!deleting) return;
                setPending(true);
                await runAction(universityAction("delete", `/batches/${encodeURIComponent(deleting.name)}`));
                setPending(false);
                setDeleting(null);
              }}
            />
          </section>
        )
      }
    </QueryView>
  );
}
