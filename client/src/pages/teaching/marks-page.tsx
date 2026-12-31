import { Fragment, useState } from "react";
import { ChevronRight, ClipboardList, Link2, Plus, Scale, Trash2 } from "lucide-react";

import { PageContainer } from "@/components/page/page-container";
import { SectionHeader } from "@/components/page/section-header";
import { EmptyState } from "@/components/states/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import Link from "@/components/ui/link";
import { Select } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { QueryView } from "@/app/route-states";
import { useSession } from "@/lib/auth";
import { useParams, useRouter, useSearchParams } from "@/lib/navigation";
import { type AssessmentFile, AssessmentFilePanel, FilesToggle } from "@/features/academics/components/assessment-files";
import { FormDialog } from "@/features/academics/components/form-dialog";
import {
  FirstOfferingRedirect,
  OfferingPicker,
  PageLoading,
  ViewSwitch,
} from "@/features/academics/components/teaching-picker";
import { universityAction, useUniversityQuery } from "@/features/academics/api";
import { runAction, TableCard } from "@/features/academics/components/ui";
import { categoryLabel, GRADE_LETTERS, type GradeRange } from "@/features/academics/lib/marks";

interface Assessment {
  id: number;
  title: string;
  totalMarks: number;
  /** Its own share of the course percentage; null shares what the category has left. */
  weightage: number | null;
  /** The classroom assignment whose returned grades fill this item, if linked. */
  assignment: { id: string; title: string; status: "DRAFT" | "SCHEDULED" | "PUBLISHED" | "CLOSED" } | null;
  /** The assessment's own files, and with an enrollmentId students' checked papers. */
  files: AssessmentFile[];
}
interface Category {
  id: number;
  type: string;
  weightage: number | null;
  component: "THEORY" | "PRACTICAL" | null;
  fromScheme: boolean;
  singleAssessment: boolean;
  /** Item weightage already given out. */
  allocated: number;
  assessments: Assessment[];
}
interface Summary {
  obtained: number;
  total: number;
  percentage: number | null;
  computedPercentage: number | null;
  adjusted: boolean;
  grade: string | null;
  computedGrade: string | null;
  gradeAdjusted: boolean;
}
interface StudentRow {
  enrollmentId: number;
  student: { id: number; name: string; rollNo: string };
  marks: Record<string, number | null>;
  summary: Summary;
  published: { grade: string; visibleFrom: Date } | null;
}
interface Sheet {
  offering: {
    course: { code: string; name: string };
    section: { label: string; batch: string; department: { code: string } };
  };
  categories: Category[];
  students: StudentRow[];
  grading: { grades: GradeRange[]; custom: boolean };
  classwork: { id: string; title: string; points: number; linked: boolean }[];
  weighted: boolean;
  totalWeightage: number;
  hasScheme: boolean;
}

const BASE = "/marks";

const schemeNote = (sheet: Sheet) =>
  sheet.weighted
    ? "Each item counts towards its category's weightage in the course's assessment scheme."
    : sheet.hasScheme
      ? `The scheme covers ${sheet.totalWeightage}% so far; percentages use raw totals until it reaches 100%.`
      : "No assessment scheme yet - an administrator sets it on the course page.";

const ASSESSMENT_FILES_HINT = "Question paper, answer key... Students don't see these.";
const paperHint = (a: Assessment) =>
  isUnreleased(a) ? "The student can open these once the assignment is published." : "The student can open these on their Marks page.";
const paperOf = (a: Assessment, enrollmentId: number) => a.files.filter((f) => f.enrollmentId === enrollmentId);

const pct = (n: number) => `${Math.round(n * 100) / 100}%`;

const categoryMeta = (c: Category) =>
  `${pct(c.weightage ?? 0)}${c.component ? ` · ${c.component === "THEORY" ? "theory" : "practical"}` : ""}` +
  (c.allocated > 0 ? ` · ${pct(c.allocated)} given to items` : "");

/** What's left of a category's weightage for one item (its own share counted back in when editing it). */
const weightageLeft = (c: Category, own: Assessment | null = null) =>
  c.weightage ? Math.max(0, c.weightage - c.allocated + (own?.weightage ?? 0)) : null;

const weightageHint = (c: Category, left: number | null) =>
  left === null
    ? `${categoryLabel(c.type)} has no weightage in the scheme, so its items can't carry one.`
    : `Up to ${pct(left)} of ${categoryLabel(c.type)}'s ${pct(c.weightage!)}. Leave empty to share what's left by marks.`;

/** Classwork students haven't been given yet: it's on the marksheet but they don't see it. */
const isUnreleased = (a: Assessment) => a.assignment?.status === "DRAFT" || a.assignment?.status === "SCHEDULED";

function ItemTags({ assessment }: { assessment: Assessment }) {
  return (
    <>
      {assessment.weightage !== null ? (
        <span className="ml-1 font-normal text-muted-foreground">· {pct(assessment.weightage)}</span>
      ) : null}
      {assessment.assignment ? <Link2 className="ml-1 inline size-3 text-muted-foreground" aria-label="From classwork" /> : null}
      {isUnreleased(assessment) ? (
        <Badge variant="secondary" className="ml-1.5">
          Draft
        </Badge>
      ) : null}
    </>
  );
}

/** Adds the next item to a category ("Quiz 3"), optionally filled from classwork. */
function AddItemDialog({ category, sheet, onClose }: { category: Category | null; sheet: Sheet; onClose: () => void }) {
  const left = category ? weightageLeft(category) : null;
  return (
    <FormDialog
      open={category !== null}
      onOpenChange={(open) => !open && onClose()}
      title={category ? `Add to ${categoryLabel(category.type)}` : ""}
      description="For physical work, marked here. Digital work marked in the classroom is added from Classwork. Items are numbered automatically (Quiz 3...); mid, practical and final are single exams."
      fields={[
        { name: "totalMarks", label: "Out of (total marks)", type: "number", required: true, min: 1, max: 1000 },
        {
          name: "weightage",
          label: "Weightage (%)",
          type: "number",
          nullable: true,
          min: 0,
          max: left ?? undefined,
          step: 0.01,
          placeholder: "Share what's left",
          hint: category ? weightageHint(category, left) : undefined,
          hidden: () => left === null,
        },
        {
          name: "assignmentId",
          label: "Fill from classwork",
          type: "select",
          hint: "Returned grades of this assignment are copied in, scaled to the total.",
          placeholder: "None - I'll enter marks myself",
          options: sheet.classwork.filter((a) => !a.linked).map((a) => ({ value: a.id, label: `${a.title} (${a.points} pts)` })),
        },
      ]}
      initialValues={{ totalMarks: 10, weightage: null, assignmentId: "" }}
      submitLabel="Add"
      onSubmit={(values) =>
        universityAction("post", `/marks/categories/${category!.id}/assessments`, {
          totalMarks: values.totalMarks,
          weightage: values.weightage ?? null,
          assignmentId: values.assignmentId || null,
        })
      }
    />
  );
}

/** Edit the percentage range of every letter grade for this section. */
function GradingDialog({ path, grading, onClose }: { path: string; grading: Sheet["grading"]; onClose: () => void }) {
  const [rows, setRows] = useState(grading.grades.map((g) => ({ ...g })));
  const set = (index: number, key: "min" | "max", value: string) =>
    setRows((current) => current.map((row, i) => (i === index ? { ...row, [key]: Number(value) } : row)));
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Grading criteria</DialogTitle>
          <DialogDescription>Each grade's range must start right above the next one, from 0 to 100%.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-[auto_1fr_1fr] items-center gap-2 text-sm">
          <span />
          <span className="text-xs font-semibold text-muted-foreground">From %</span>
          <span className="text-xs font-semibold text-muted-foreground">To %</span>
          {rows.map((row, i) => (
            <div key={row.grade} className="contents">
              <span className="w-10 font-bold">{row.grade}</span>
              <Input type="number" aria-label={`${row.grade} from`} value={row.min} onChange={(e) => set(i, "min", e.target.value)} />
              <Input type="number" aria-label={`${row.grade} to`} value={row.max} onChange={(e) => set(i, "max", e.target.value)} />
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={async () => {
              if (await runAction(universityAction("put", `${path}/grading`, { grades: rows }))) onClose();
            }}
          >
            Save criteria
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** By assessment: every student's marks for one item at once; change its total or weightage, or delete it. */
function AssessmentDialog({ assessment, sheet, onClose }: { assessment: Assessment; sheet: Sheet; onClose: () => void }) {
  const category = sheet.categories.find((c) => c.assessments.some((a) => a.id === assessment.id))!;
  const left = weightageLeft(category, assessment);
  // Only the boxes the teacher changed, so the sheet refreshing (a file was attached) never undoes typing.
  const [edits, setEdits] = useState<Record<number, string>>({});
  const [openFiles, setOpenFiles] = useState<number | null>(null);
  const [total, setTotal] = useState(String(assessment.totalMarks));
  const [weightage, setWeightage] = useState(assessment.weightage === null ? "" : String(assessment.weightage));
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function save() {
    setSaving(true);
    const newWeightage = weightage.trim() === "" ? null : Number(weightage);
    if (Number(total) !== assessment.totalMarks || newWeightage !== assessment.weightage) {
      const ok = await runAction(
        universityAction("put", `/marks/assessments/${assessment.id}`, { totalMarks: Number(total), weightage: newWeightage }),
      );
      if (!ok) {
        setSaving(false);
        return;
      }
    }
    // Untouched boxes aren't sent: a new total re-scales linked classwork marks on the server,
    // and re-sending the old values would undo that.
    const before = new Map(sheet.students.map((s) => [s.enrollmentId, s.marks[assessment.id] ?? null]));
    const records = Object.entries(edits)
      .map(([enrollmentId, value]) => ({ enrollmentId: Number(enrollmentId), obtained: value === "" ? null : Number(value) }))
      .filter((r) => r.obtained !== before.get(r.enrollmentId));
    const ok =
      records.length === 0 || (await runAction(universityAction("put", `/marks/assessments/${assessment.id}/marks`, { records })));
    setSaving(false);
    if (ok) onClose();
  }

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{assessment.title}</DialogTitle>
            <DialogDescription>
              {assessment.assignment
                ? `Filled from the classroom assignment "${assessment.assignment.title}": each grade is copied here when it's marked, scaled to this total.` +
                  (isUnreleased(assessment) ? " Students don't see it until the assignment is published." : "")
                : "Leave a box empty for a student who hasn't been marked yet."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="total-marks">Out of</Label>
              <Input id="total-marks" type="number" min={1} className="w-28" value={total} onChange={(e) => setTotal(e.target.value)} />
            </div>
            {left !== null ? (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="item-weightage">Weightage (%)</Label>
                <Input
                  id="item-weightage"
                  type="number"
                  min={0}
                  max={left}
                  step="any"
                  placeholder="Shared"
                  className="w-28"
                  value={weightage}
                  onChange={(e) => setWeightage(e.target.value)}
                />
              </div>
            ) : null}
          </div>
          <p className="-mt-2 text-xs text-muted-foreground">{weightageHint(category, left)}</p>
          <div className="flex flex-col gap-1.5">
            <Label>Assessment files</Label>
            <AssessmentFilePanel
              assessmentId={assessment.id}
              files={assessment.files.filter((f) => f.enrollmentId === null)}
              hint={ASSESSMENT_FILES_HINT}
            />
          </div>
          <div className="flex flex-col divide-y divide-border">
            {sheet.students.map((s) => {
              const paper = paperOf(assessment, s.enrollmentId);
              const open = openFiles === s.enrollmentId;
              return (
                <div key={s.enrollmentId} className="flex flex-col gap-2 py-2 text-sm">
                  <div className="flex items-center gap-2">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-semibold">{s.student.name}</span>
                      <span className="font-mono text-xs text-muted-foreground">{s.student.rollNo}</span>
                    </span>
                    <FilesToggle
                      count={paper.length}
                      open={open}
                      label={`Files for ${s.student.name}`}
                      onClick={() => setOpenFiles(open ? null : s.enrollmentId)}
                    />
                    <Input
                      type="number"
                      min={0}
                      max={Number(total)}
                      step={0.5}
                      className="w-24 shrink-0"
                      aria-label={`Marks for ${s.student.name}`}
                      value={edits[s.enrollmentId] ?? s.marks[assessment.id] ?? ""}
                      onChange={(e) => setEdits((current) => ({ ...current, [s.enrollmentId]: e.target.value }))}
                    />
                  </div>
                  {open ? (
                    <AssessmentFilePanel
                      assessmentId={assessment.id}
                      enrollmentId={s.enrollmentId}
                      files={paper}
                      hint={paperHint(assessment)}
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
          <DialogFooter className="gap-2 sm:justify-between">
            {assessment.assignment ? (
              // Classwork items leave the marksheet from the classroom, so the two never disagree.
              <p className="self-center text-xs text-muted-foreground">To remove it, edit or delete the assignment in Classwork.</p>
            ) : (
              <Button variant="outline" onClick={() => setDeleting(true)}>
                <Trash2 /> Delete
              </Button>
            )}
            <Button onClick={save} disabled={saving}>
              {saving ? "Saving…" : "Save marks"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${assessment.title}?`}
        description="Its marks and attached files are deleted for every student."
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          await runAction(universityAction("delete", `/marks/assessments/${assessment.id}`));
          setDeleting(false);
          onClose();
        }}
      />
    </>
  );
}

function GradeCell({ summary, published }: Pick<StudentRow, "summary" | "published">) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="font-semibold">{summary.grade ?? "-"}</span>
      {summary.gradeAdjusted ? <Badge variant="warning">Changed</Badge> : null}
      {published ? <Badge variant="info">Released {published.grade}</Badge> : null}
    </div>
  );
}

/** Students view: one row per registered student; each opens their marksheet. */
function StudentsView({ sheet, path }: { sheet: Sheet; path: string }) {
  const router = useRouter();
  if (sheet.students.length === 0) {
    return <EmptyState icon={ClipboardList} title="No students registered yet" description="Students appear here once they register for this course." />;
  }
  return (
    <TableCard>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Student</TableHead>
            <TableHead className="text-right">Marked</TableHead>
            <TableHead className="text-right">Percentage</TableHead>
            <TableHead>Grade</TableHead>
            <TableHead className="w-10" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {sheet.students.map((s) => {
            const items = Object.values(s.marks);
            const href = `${BASE}/${path}/${s.enrollmentId}`;
            return (
              <TableRow key={s.enrollmentId} className="cursor-pointer" onClick={() => router.push(href)}>
                <TableCell>
                  <Link href={href} className="flex flex-col" onClick={(e) => e.stopPropagation()}>
                    <span className="font-semibold">{s.student.name}</span>
                    <span className="font-mono text-xs text-muted-foreground">{s.student.rollNo}</span>
                  </Link>
                </TableCell>
                <TableCell className="text-right tabular-nums text-sm">
                  {items.filter((m) => m !== null).length}/{items.length}
                </TableCell>
                <TableCell className="text-right tabular-nums">{s.summary.percentage === null ? "-" : `${s.summary.percentage}%`}</TableCell>
                <TableCell>
                  <GradeCell summary={s.summary} published={s.published} />
                </TableCell>
                <TableCell>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableCard>
  );
}

/** By assessment view: the categories with their items, and every student's marks in one grid. */
function AssessmentsView({ sheet }: { sheet: Sheet }) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [adding, setAdding] = useState<Category | null>(null);
  const assessments = sheet.categories.flatMap((c) => c.assessments);
  // Looked up by id, so the open dialog follows the sheet as files are attached.
  const editing = assessments.find((a) => a.id === editingId);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {sheet.categories.map((category) => (
          <Card key={category.id} className="flex flex-col gap-2 p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-col">
                <span className="font-semibold">{categoryLabel(category.type)}</span>
                <span className="text-xs text-muted-foreground">{categoryMeta(category)}</span>
              </div>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Add to ${categoryLabel(category.type)}`}
                disabled={category.singleAssessment && category.assessments.length > 0}
                onClick={() => setAdding(category)}
              >
                <Plus />
              </Button>
            </div>
            {category.assessments.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nothing yet.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {category.assessments.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => setEditingId(a.id)}
                    className="rounded-md border border-border px-2 py-1 text-xs font-semibold hover:border-gold hover:bg-accent"
                    title={a.assignment ? `From classwork: ${a.assignment.title}` : undefined}
                  >
                    {a.title} <span className="font-normal text-muted-foreground">/{a.totalMarks}</span>
                    <ItemTags assessment={a} />
                  </button>
                ))}
              </div>
            )}
          </Card>
        ))}
      </div>
      {sheet.students.length === 0 ? (
        <EmptyState icon={ClipboardList} title="No students registered yet" />
      ) : (
        <TableCard>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead>
                {assessments.map((a) => (
                  <TableHead key={a.id} className="text-right">
                    <button onClick={() => setEditingId(a.id)}>
                      {a.title}
                    </button>
                  </TableHead>
                ))}
                <TableHead className="text-right">%</TableHead>
                <TableHead>Grade</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sheet.students.map((s) => (
                <TableRow key={s.enrollmentId}>
                  <TableCell>
                    <span className="flex flex-col">
                      <span className="font-semibold">{s.student.name}</span>
                      <span className="font-mono text-xs text-muted-foreground">{s.student.rollNo}</span>
                    </span>
                  </TableCell>
                  {assessments.map((a) => (
                    <TableCell key={a.id} className="text-right tabular-nums">
                      {s.marks[a.id] ?? <span className="text-muted-foreground">-</span>}
                    </TableCell>
                  ))}
                  <TableCell className="text-right tabular-nums">{s.summary.percentage ?? "-"}</TableCell>
                  <TableCell>
                    <GradeCell summary={s.summary} published={s.published} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableCard>
      )}
      {editing ? <AssessmentDialog assessment={editing} sheet={sheet} onClose={() => setEditingId(null)} /> : null}
      <AddItemDialog category={adding} sheet={sheet} onClose={() => setAdding(null)} />
    </div>
  );
}

/** One student's marksheet: every category of the scheme with its items, and a marks box for each. */
function Marksheet({ sheet, row, path, isAdmin }: { sheet: Sheet; row: StudentRow; path: string; isAdmin: boolean }) {
  // Only the boxes the teacher changed, so the sheet refreshing (a file was attached) never undoes typing.
  const [edits, setEdits] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState<Category | null>(null);
  const index = sheet.students.findIndex((s) => s.enrollmentId === row.enrollmentId);
  const previous = sheet.students[index - 1];
  const next = sheet.students[index + 1];

  const changed = Object.entries(edits)
    .map(([id, value]) => ({ assessmentId: Number(id), obtained: value === "" ? null : Number(value) }))
    .filter((r) => r.obtained !== (row.marks[r.assessmentId] ?? null));

  async function save() {
    setSaving(true);
    if (await runAction(universityAction("put", `/marks/enrollments/${row.enrollmentId}/marks`, { records: changed }))) setEdits({});
    setSaving(false);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" disabled={!previous} asChild={Boolean(previous)}>
            {previous ? <Link replace href={`${BASE}/${path}/${previous.enrollmentId}`}>Previous</Link> : <span>Previous</span>}
          </Button>
          <Button variant="outline" size="sm" disabled={!next} asChild={Boolean(next)}>
            {next ? <Link replace href={`${BASE}/${path}/${next.enrollmentId}`}>Next</Link> : <span>Next</span>}
          </Button>
        </div>
      </div>

      <Card className="flex flex-wrap items-end gap-x-8 gap-y-4 p-5">
        <div className="flex flex-col">
          <span className="text-lg font-bold">{row.student.name}</span>
          <span className="font-mono text-xs text-muted-foreground">{row.student.rollNo}</span>
        </div>
        <div className="flex flex-col">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Percentage</span>
          {isAdmin ? (
            <Input
              key={`${row.enrollmentId}-${row.summary.percentage}`}
              type="number"
              aria-label="Course percentage"
              className="h-9 w-24"
              defaultValue={row.summary.percentage ?? ""}
              title={row.summary.adjusted ? `Adjusted (calculated ${row.summary.computedPercentage ?? "-"}%)` : "Calculated from marks"}
              onBlur={async (e) => {
                const value = e.target.value === "" ? null : Number(e.target.value);
                if (value !== row.summary.percentage) {
                  await runAction(universityAction("put", `/marks/enrollments/${row.enrollmentId}/percentage`, { percentage: value }));
                }
              }}
            />
          ) : (
            <span className="text-2xl font-bold tabular-nums">{row.summary.percentage === null ? "-" : `${row.summary.percentage}%`}</span>
          )}
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Grade</span>
          <Select
            className="h-9 w-28"
            aria-label="Grade"
            value={row.summary.gradeAdjusted ? (row.summary.grade ?? "") : ""}
            onChange={(e) =>
              runAction(universityAction("put", `/marks/enrollments/${row.enrollmentId}/grade`, { grade: e.target.value || null }))
            }
          >
            <option value="">{row.summary.computedGrade ? `${row.summary.computedGrade} (calculated)` : "-"}</option>
            {GRADE_LETTERS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </Select>
        </label>
        {row.published ? <Badge variant="info">Released {row.published.grade}</Badge> : null}
      </Card>

      {sheet.categories.length === 0 ? (
        <EmptyState icon={ClipboardList} title="No assessment scheme yet" description="An administrator sets the course's assessments on the course page." />
      ) : (
        <TableCard>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Assessment</TableHead>
                <TableHead className="text-right">Out of</TableHead>
                <TableHead className="text-right">Marks</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sheet.categories.map((category) => (
                <CategoryRows
                  key={category.id}
                  category={category}
                  row={row}
                  edits={edits}
                  onChange={(id, value) => setEdits((current) => ({ ...current, [id]: value }))}
                  onAdd={() => setAdding(category)}
                />
              ))}
            </TableBody>
          </Table>
        </TableCard>
      )}
      <div className="flex justify-end">
        <Button onClick={save} disabled={saving || changed.length === 0}>
          {saving ? "Saving…" : "Save marksheet"}
        </Button>
      </div>
      <AddItemDialog category={adding} sheet={sheet} onClose={() => setAdding(null)} />
    </div>
  );
}

function CategoryRows({
  category,
  row,
  edits,
  onChange,
  onAdd,
}: {
  category: Category;
  row: StudentRow;
  edits: Record<number, string>;
  onChange: (assessmentId: number, value: string) => void;
  onAdd: () => void;
}) {
  const [openFiles, setOpenFiles] = useState<number | null>(null);
  const canAdd = !(category.singleAssessment && category.assessments.length > 0);
  return (
    <>
      <TableRow className="bg-muted/50 hover:bg-muted/50">
        <TableCell colSpan={3}>
          <div className="flex items-center justify-between gap-2">
            <span>
              <span className="font-bold">{categoryLabel(category.type)}</span>{" "}
              <span className="text-xs text-muted-foreground">· {categoryMeta(category)}</span>
            </span>
            {canAdd ? (
              <Button size="sm" variant="ghost" onClick={onAdd} aria-label={`Add to ${categoryLabel(category.type)}`}>
                <Plus /> Add
              </Button>
            ) : null}
          </div>
        </TableCell>
      </TableRow>
      {category.assessments.length === 0 ? (
        <TableRow>
          <TableCell colSpan={3} className="pl-6 text-sm text-muted-foreground">
            No items yet.
          </TableCell>
        </TableRow>
      ) : (
        category.assessments.map((a) => {
          const paper = paperOf(a, row.enrollmentId);
          const open = openFiles === a.id;
          return (
            <Fragment key={a.id}>
              <TableRow>
                <TableCell className="pl-6">
                  {a.title}
                  <span className="text-xs">
                    <ItemTags assessment={a} />
                  </span>
                  {a.assignment ? (
                    <span className="ml-1.5 text-xs text-muted-foreground" title={`Filled when "${a.assignment.title}" is marked`}>
                      {a.assignment.title}
                    </span>
                  ) : null}
                </TableCell>
                <TableCell className="text-right tabular-nums">{a.totalMarks}</TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-1 sm:gap-2">
                    <FilesToggle
                      count={paper.length}
                      open={open}
                      label={`Files for ${a.title}`}
                      onClick={() => setOpenFiles(open ? null : a.id)}
                    />
                    <Input
                      type="number"
                      min={0}
                      max={a.totalMarks}
                      step={0.5}
                      className="h-8 w-20 text-right sm:w-24"
                      aria-label={`Marks for ${a.title}`}
                      value={edits[a.id] ?? row.marks[a.id] ?? ""}
                      onChange={(e) => onChange(a.id, e.target.value)}
                    />
                  </div>
                </TableCell>
              </TableRow>
              {open ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={3} className="whitespace-normal">
                    {/* w-0 + min-w-full: a long file name is cut short instead of widening the table. */}
                    <div className="w-0 min-w-full">
                      <AssessmentFilePanel assessmentId={a.id} enrollmentId={row.enrollmentId} files={paper} hint={paperHint(a)} />
                    </div>
                  </TableCell>
                </TableRow>
              ) : null}
            </Fragment>
          );
        })
      )}
    </>
  );
}

/** /marks/:sectionId/:courseId[/:enrollmentId] - marks for one course section the viewer teaches. */
function OfferingMarks({ sectionId, courseId, enrollmentId }: { sectionId: number; courseId: number; enrollmentId: number | null }) {
  const path = `${sectionId}/${courseId}`;
  const query = useUniversityQuery<Sheet>(`/marks/${path}`);
  const isAdmin = useSession().data?.user.role === "ADMIN";
  const byAssessment = useSearchParams().get("view") === "assessment";
  const [grading, setGrading] = useState(false);

  return (
    <QueryView query={query} loading={<PageLoading />}>
      {(sheet) => {
        const row = enrollmentId === null ? null : (sheet.students.find((s) => s.enrollmentId === enrollmentId) ?? null);
        const { course, section } = sheet.offering;
        return (
          <PageContainer>
            <SectionHeader
              title="Marks"
              description={`${course.code} ${course.name} · ${section.department.code} ${section.batch}-${section.label}. ${schemeNote(sheet)}`}
              breadcrumbs={[
                { label: "Marks", href: `${BASE}/${path}` },
                ...(row ? [{ label: row.student.name }] : []),
              ]}
              actions={
                <Button variant="outline" onClick={() => setGrading(true)}>
                  <Scale /> Grading criteria{sheet.grading.custom ? " (custom)" : ""}
                </Button>
              }
            />
            <OfferingPicker base={BASE} sectionId={sectionId} courseId={courseId} />
            {enrollmentId !== null ? (
              row ? (
                <Marksheet key={row.enrollmentId} sheet={sheet} row={row} path={path} isAdmin={isAdmin} />
              ) : (
                <EmptyState icon={ClipboardList} title="Student not found" description="They aren't registered in this course section." />
              )
            ) : (
              <>
                <ViewSwitch
                  options={[
                    { label: "Students", href: `${BASE}/${path}`, active: !byAssessment },
                    { label: "By assessment", href: `${BASE}/${path}?view=assessment`, active: byAssessment },
                  ]}
                />
                {byAssessment ? <AssessmentsView sheet={sheet} /> : <StudentsView sheet={sheet} path={path} />}
              </>
            )}
            {grading ? <GradingDialog path={`/marks/${path}`} grading={sheet.grading} onClose={() => setGrading(false)} /> : null}
          </PageContainer>
        );
      }}
    </QueryView>
  );
}

/** Marks (teachers and admins), from the sidebar. */
export default function MarksPage() {
  const params = useParams<{ sectionId?: string; courseId?: string; enrollmentId?: string }>();
  if (!params.sectionId || !params.courseId) {
    return (
      <FirstOfferingRedirect
        base={BASE}
        title="Marks"
        description="Enter marks for the course sections you teach."
      />
    );
  }
  return (
    <OfferingMarks
      key={`${params.sectionId}/${params.courseId}`}
      sectionId={Number(params.sectionId)}
      courseId={Number(params.courseId)}
      enrollmentId={params.enrollmentId ? Number(params.enrollmentId) : null}
    />
  );
}
