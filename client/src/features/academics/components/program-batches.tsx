import { useState } from "react";
import { BookOpen, CalendarRange, ChevronRight, ClipboardPen, Layers, LayoutList, Pencil, Plus, Trash2, Users } from "lucide-react";

import { BATCH_STATUS_LABELS, type BatchStatus, batchStatus } from "@portal/shared/academics/programs";
import { formatDay, instituteToday } from "@portal/shared/sales/dates";

import { BackLink, BlockHeading, ClassicButton, DetailHeader, type PillTone, StatusPill } from "@/components/classic/classic";
import { PageContainer } from "@/components/page/page-container";
import { ListSkeleton } from "@/components/states/skeletons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import Link from "@/components/ui/link";
import { QueryView } from "@/app/route-states";
import { useRouter } from "@/lib/navigation";

import { universityAction, useDepartment, useProgramBatches } from "../api";
import type { Department, ProgramBatch, ProgramBatchRow } from "../types";
import { AddProgramBatchDialog, EditProgramBatchDialog } from "./structure-dialogs";
import { ColourTile, runAction } from "./ui";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const TONES: Record<BatchStatus, PillTone> = { RUNNING: "success", UPCOMING: "primary", FINISHED: "muted" };

/** "4 Jan – 14 Feb 2027"; both years when they differ. */
export function batchDatesLabel({ startsOn, endsOn }: ProgramBatch) {
  const start = formatDay(startsOn);
  return `${startsOn.slice(0, 4) === endsOn.slice(0, 4) ? start.slice(0, -5) : start} – ${formatDay(endsOn)}`;
}

/** The batch to show for a program: one that is running, else the next, else the last. Expects latest start first. */
export function mainBatch(batches: ProgramBatch[]): ProgramBatch | undefined {
  const withStatus = (status: BatchStatus) => batches.filter((b) => batchStatus(b.startsOn, b.endsOn) === status);
  return withStatus("RUNNING")[0] ?? withStatus("UPCOMING").at(-1) ?? batches[0];
}

function BatchStatusPill({ batch }: { batch: ProgramBatch }) {
  const status = batchStatus(batch.startsOn, batch.endsOn);
  return <StatusPill tone={TONES[status]}>{BATCH_STATUS_LABELS[status]}</StatusPill>;
}

function DeleteBatchDialog({ batch, onClose, onDeleted }: { batch: ProgramBatch | null; onClose: () => void; onDeleted?: () => void }) {
  const [pending, setPending] = useState(false);
  return (
    <ConfirmDialog
      open={batch !== null}
      onOpenChange={(open) => !open && onClose()}
      title={`Delete batch ${batch?.name}?`}
      description="Its sections, course offerings and teacher assignments are deleted, and its classrooms are archived. Its number won't be used again."
      confirmLabel="Delete"
      destructive
      pending={pending}
      onConfirm={async () => {
        if (!batch) return;
        setPending(true);
        const deleted = await runAction(universityAction("delete", `/program-batches/${encodeURIComponent(batch.name)}`));
        setPending(false);
        onClose();
        if (deleted) onDeleted?.();
      }}
    />
  );
}

function Stat({ icon: Icon, label }: { icon: typeof Users; label: string }) {
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap">
      <Icon className="size-4 shrink-0" aria-hidden />
      {label}
    </span>
  );
}

const refusal = (batch: ProgramBatchRow) =>
  batch.students > 0 ? `Move or remove its ${plural(batch.students, "student")} first` : undefined;

/** Batches as rows that open the batch, with Edit and Delete beside them. */
export function ProgramBatchList({ batches, showProgram = true }: { batches: ProgramBatchRow[]; showProgram?: boolean }) {
  const [editing, setEditing] = useState<ProgramBatchRow | null>(null);
  const [deleting, setDeleting] = useState<ProgramBatchRow | null>(null);
  return (
    <div className="flex flex-col gap-3">
      {batches.map((batch) => (
        <Card
          key={batch.name}
          className="flex flex-col gap-3 p-4 transition-colors hover:border-gold lg:flex-row lg:items-center lg:gap-4 lg:px-5"
        >
          <Link
            href={`/admin/batches/${encodeURIComponent(batch.name)}`}
            className="flex min-w-0 flex-1 flex-col gap-3 lg:flex-row lg:items-center lg:gap-4"
          >
            <span className="flex min-w-0 flex-1 items-center gap-4">
              <ColourTile color={batch.department.color} bg={batch.department.bg} className="text-xs font-bold">
                {batch.department.code.slice(0, 4)}
              </ColourTile>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-heading text-base font-bold">{batch.name}</span>
                  <BatchStatusPill batch={batch} />
                </span>
                {showProgram ? <span className="text-sm">{batch.department.name}</span> : null}
                <span className="text-sm text-muted-foreground">{batchDatesLabel(batch)}</span>
              </span>
            </span>
            <span className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted-foreground">
              <Stat icon={LayoutList} label={plural(batch.sections, "section")} />
              <Stat icon={BookOpen} label={plural(batch.courses, "course")} />
              <Stat icon={Users} label={plural(batch.students, "student")} />
              <ChevronRight className="hidden size-4 lg:block" aria-hidden />
            </span>
          </Link>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              className="border-gold/40 bg-gold-soft text-foreground hover:bg-gold-soft hover:brightness-95"
              aria-label={`Edit ${batch.name}`}
              onClick={() => setEditing(batch)}
            >
              <Pencil /> Edit
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="border-destructive-border bg-destructive-soft text-destructive hover:border-destructive hover:bg-destructive-soft hover:text-destructive"
              aria-label={`Delete ${batch.name}`}
              disabled={batch.students > 0}
              title={refusal(batch)}
              onClick={() => setDeleting(batch)}
            >
              <Trash2 /> Delete
            </Button>
          </div>
        </Card>
      ))}
      {editing ? <EditBatchDialog batch={editing} onClose={() => setEditing(null)} /> : null}
      <DeleteBatchDialog batch={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}

/** Loads its program, whose timeframe moves the end date with the start date. */
function EditBatchDialog({ batch, onClose }: { batch: ProgramBatchRow; onClose: () => void }) {
  const program = useDepartment(batch.department.id).data?.department;
  return (
    <EditProgramBatchDialog open onOpenChange={(open) => !open && onClose()} batch={batch} program={program} />
  );
}

/** The batches of one program, on its page. */
export function ProgramBatches({ program }: { program: Department }) {
  const query = useProgramBatches();
  const [adding, setAdding] = useState(false);
  return (
    <section className="mt-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-4">
        <BlockHeading className="mb-0">Batches</BlockHeading>
        <ClassicButton onClick={() => setAdding(true)}>
          <Plus className="size-4" /> Add batch
        </ClassicButton>
      </div>
      <QueryView query={query} loading={<ListSkeleton rows={2} />}>
        {({ batches }) => {
          const own = batches.filter((b) => b.department.id === program.id);
          return own.length === 0 ? (
            <p className="rounded-[10px] border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
              No batches yet. Add one each time this program is offered.
            </p>
          ) : (
            <ProgramBatchList batches={own} showProgram={false} />
          );
        }}
      </QueryView>
      <AddProgramBatchDialog open={adding} onOpenChange={setAdding} programs={[program]} programId={program.id} />
    </section>
  );
}

/** One batch's page: its dates, its sections and the courses it is taught. */
export function ProgramBatchView({ batch }: { batch: ProgramBatchRow }) {
  const router = useRouter();
  const query = useDepartment(batch.department.id);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const programHref = `/admin/diplomas/${batch.department.id}`;
  return (
    <PageContainer className="gap-0">
      <div className="mb-4">
        <BackLink fallback="/admin/batches">Back to Batches</BackLink>
      </div>
      <DetailHeader
        tile={batch.department.code}
        color={batch.department.color}
        bg={batch.department.bg}
        title={
          <span className="flex flex-wrap items-center gap-3">
            Batch {batch.name} <BatchStatusPill batch={batch} />
          </span>
        }
        meta={
          <>
            <span>
              <Layers aria-hidden />
              <Link href={programHref} className="font-semibold hover:underline">
                {batch.department.name}
              </Link>
            </span>
            <span>
              <CalendarRange aria-hidden /> {batchDatesLabel(batch)}
            </span>
            <span>
              <ClipboardPen aria-hidden />{" "}
              {batch.registerBy < instituteToday() ? "Registration closed" : "Students register by"} {formatDay(batch.registerBy)}
            </span>
            <span>
              <Users aria-hidden /> {plural(batch.students, "student")}
            </span>
          </>
        }
        action={
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              <Pencil /> Edit
            </Button>
            <Button size="sm" variant="outline" disabled={batch.students > 0} title={refusal(batch)} onClick={() => setDeleting(true)}>
              <Trash2 /> Delete
            </Button>
          </div>
        }
      />
      <QueryView query={query} loading={<ListSkeleton rows={4} />}>
        {({ department }) => {
          const sections = department.sections.filter((s) => s.batch === batch.name).sort((a, b) => a.label.localeCompare(b.label));
          const courses = [
            ...new Map(sections.flatMap((s) => s.courseLinks.map((link) => [link.courseId, link.course] as const))).values(),
          ].sort((a, b) => a.code.localeCompare(b.code));
          return (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <BlockHeading className="mb-0">Sections</BlockHeading>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => runAction(universityAction("post", "/sections", { departmentId: department.id, batch: batch.name }))}
                >
                  <Plus /> Add section
                </Button>
              </div>
              <div className="mb-8 flex flex-wrap gap-2">
                {sections.map((section) => (
                  <Link
                    key={section.id}
                    href={`/admin/sections/${section.id}`}
                    className="rounded-md border border-border bg-card px-4 py-3 text-sm hover:border-gold hover:bg-accent"
                  >
                    <span className="font-semibold">Section {section.label}</span>
                    <span className="ml-2 text-xs text-muted-foreground">
                      {plural(section._count.students, "student")} · {plural(section.courseLinks.length, "course")}
                    </span>
                  </Link>
                ))}
                {sections.length === 0 ? <p className="text-sm text-muted-foreground">No sections in this batch.</p> : null}
              </div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <BlockHeading className="mb-0">Courses</BlockHeading>
                {sections.length > 0 ? (
                  <Button size="sm" variant="outline" asChild>
                    <Link href={`/admin/offerings/${department.id}/${encodeURIComponent(batch.name)}`}>Change courses</Link>
                  </Button>
                ) : null}
              </div>
              {courses.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {department.courses.length === 0 ? (
                    <>
                      This program has no courses yet.{" "}
                      <Link href={`${programHref}/courses`} className="font-semibold text-primary hover:underline">
                        Add its courses
                      </Link>{" "}
                      and this batch gets them too.
                    </>
                  ) : (
                    "This batch has no courses."
                  )}
                </p>
              ) : (
                <Card className="divide-y divide-border p-0">
                  {courses.map((course) => {
                    const teachers = [
                      ...new Set(sections.flatMap((s) => s.courseLinks.filter((l) => l.courseId === course.id && l.teacher).map((l) => l.teacher!.name))),
                    ];
                    return (
                      <Link key={course.id} href={`/admin/courses/${course.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm hover:bg-accent">
                        <span className="min-w-20 font-semibold text-muted-foreground">{course.code}</span>
                        <span className="min-w-0 basis-full font-semibold sm:flex-1 sm:basis-0">{course.name}</span>
                        <span className="text-muted-foreground">{teachers.join(", ") || "No teacher yet"}</span>
                        <span className="whitespace-nowrap text-muted-foreground">{course.creditHours} CR</span>
                      </Link>
                    );
                  })}
                </Card>
              )}
            </>
          );
        }}
      </QueryView>
      {editing ? <EditBatchDialog batch={batch} onClose={() => setEditing(false)} /> : null}
      <DeleteBatchDialog batch={deleting ? batch : null} onClose={() => setDeleting(false)} onDeleted={() => router.push(programHref)} />
    </PageContainer>
  );
}
