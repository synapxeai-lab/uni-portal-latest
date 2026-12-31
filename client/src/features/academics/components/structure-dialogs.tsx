import {
  batchPrefix,
  defaultRegisterBy,
  DURATION_UNIT_LABELS,
  DURATION_UNITS,
  type DurationUnit,
  endOfDuration,
  formatDuration,
  MAX_DURATION,
  PROGRAM_TYPE_LABELS,
  PROGRAM_TYPES,
  suggestProgramCode,
} from "@portal/shared/academics/programs";
import { formatDay, isDay } from "@portal/shared/sales/dates";

import { universityAction } from "../api";
import type { BatchDetail, Course, Department, ExtraFee, ProgramBatch, ProgrammeCategory } from "../types";
import { FormDialog, type FieldValue } from "./form-dialog";

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (data: unknown) => void;
}

/** Diploma colour pairs (same as the server's programme colours). */
export const DIPLOMA_COLOURS = [
  { name: "Amber", color: "#b45309", bg: "#fef3c7" },
  { name: "Rose", color: "#be185d", bg: "#fce7f3" },
  { name: "Blue", color: "#1565c0", bg: "#e8f1fd" },
  { name: "Teal", color: "#0f766e", bg: "#ccfbf1" },
  { name: "Purple", color: "#6b21a8", bg: "#f3e8ff" },
  { name: "Red", color: "#b91c1c", bg: "#fef2f2" },
  { name: "Green", color: "#166534", bg: "#dcfce7" },
  { name: "Orange", color: "#92400e", bg: "#ffedd5" },
  { name: "Stone", color: "#44403c", bg: "#f5f5f4" },
];

export function ProgrammeDialog({ category, ...props }: DialogProps & { category?: ProgrammeCategory }) {
  return (
    <FormDialog
      {...props}
      title={category ? "Edit main programme" : "Add main programme"}
      description="A main programme groups programs, e.g. Culinary Programmes."
      fields={[
        { name: "label", label: "Name", required: true, placeholder: "e.g. Bakery Programmes" },
        { name: "description", label: "Description", type: "textarea", required: true },
      ]}
      initialValues={category}
      submitLabel={category ? "Save" : "Add programme"}
      onSubmit={(values) =>
        category
          ? universityAction("put", `/programme-categories/${category.id}`, values)
          : universityAction("post", "/programme-categories", values)
      }
    />
  );
}

/** The code follows the name until it's typed. */
function deriveProgram(values: Record<string, FieldValue>, changed: string, before: Record<string, FieldValue>) {
  if (changed === "name" && (!before.code || before.code === suggestProgramCode(String(before.name ?? "")))) {
    return { ...values, code: suggestProgramCode(String(values.name ?? "")) };
  }
  return values;
}

/** Add or edit a program (ABS, DTM...) under a main programme. */
export function ProgramDialog({
  department,
  categories,
  defaultCategory,
  ...props
}: DialogProps & {
  department?: Department;
  categories: ProgrammeCategory[];
  defaultCategory?: string;
}) {
  const colourIndex = department
    ? Math.max(0, DIPLOMA_COLOURS.findIndex((c) => c.color === department.color))
    : 0;
  // Programs added before these were asked for can be saved without them.
  const timeframeRequired = !department || Boolean(department.durationCount);
  return (
    <FormDialog
      {...props}
      wide
      title={department ? "Edit program" : "Add program"}
      description={department ? undefined : "You add its courses on the next page. Its dates come with each batch."}
      derive={department ? undefined : deriveProgram}
      fields={[
        { name: "name", label: "Program name", required: true, wide: true, placeholder: "e.g. Level 2 Award in Barista Skills" },
        {
          name: "type",
          label: "Category",
          type: "select",
          required: !department || Boolean(department.type),
          placeholder: "Award, certificate or diploma",
          options: PROGRAM_TYPES.map((t) => ({ value: t, label: PROGRAM_TYPE_LABELS[t] })),
        },
        { name: "code", label: "Code", required: true, placeholder: "e.g. ABS", hint: "Short and unique." },
        {
          name: "durationCount",
          label: "Timeframe",
          type: "number",
          nullable: true,
          required: timeframeRequired,
          min: 1,
          max: MAX_DURATION,
          placeholder: "e.g. 6",
          hint: "How long it takes. Sets the end date of its batches.",
        },
        {
          name: "durationUnit",
          label: "Weeks or months",
          type: "select",
          required: timeframeRequired,
          placeholder: "Select…",
          options: DURATION_UNITS.map((u) => ({ value: u, label: DURATION_UNIT_LABELS[u] })),
        },
        {
          name: "category",
          label: "Main programme",
          type: "select",
          required: true,
          extra: true,
          options: categories.map((c) => ({ value: c.key, label: c.label })),
        },
        {
          name: "semester",
          label: "Semester",
          type: "number",
          min: 1,
          max: 20,
          extra: true,
          hint: department ? undefined : "Leave empty to make it the programme's next semester.",
        },
        { name: "head", label: "Head", extra: true },
        { name: "discountRate", label: "Whole-program discount (%)", type: "number", min: 0, max: 100, step: 0.5, extra: true },
        {
          name: "colour",
          label: "Colour",
          type: "select",
          extra: true,
          options: DIPLOMA_COLOURS.map((c, index) => ({ value: String(index), label: c.name })),
        },
        { name: "description", label: "Description", type: "textarea", extra: true },
      ]}
      initialValues={{
        ...department,
        category: department?.category ?? defaultCategory ?? "",
        semester: department?.semester ?? "",
        discountRate: department?.discountRate ?? 0,
        colour: String(colourIndex),
      }}
      submitLabel={department ? "Save" : "Add program"}
      onSubmit={(values) => {
        const { colour, ...rest } = values;
        const pair = DIPLOMA_COLOURS[Number(colour) || 0];
        const body = { ...rest, color: pair.color, bg: pair.bg };
        return department
          ? universityAction("put", `/departments/${department.id}`, body)
          : universityAction("post", "/departments", body);
      }}
    />
  );
}

export function CourseDialog({
  course,
  departments,
  defaultDepartmentId,
  ...props
}: DialogProps & { course?: Course; departments: Department[]; defaultDepartmentId?: number }) {
  const departmentOptions = departments.map((d) => ({ value: d.id, label: `${d.code} - ${d.name}` }));
  return (
    <FormDialog
      {...props}
      wide
      title={course ? "Edit course" : "Add course"}
      description={
        course
          ? undefined
          : "Pick every diploma that teaches this course; each gets its own copy with the same code."
      }
      fields={[
        { name: "name", label: "Course name", required: true, wide: true },
        { name: "code", label: "Code", required: true },
        { name: "creditHours", label: "Credit hours", type: "number", required: true, min: 1, max: 100 },
        { name: "fee", label: "Fee (Rs.)", type: "number", min: 0 },
        { name: "discountRate", label: "Discount (%)", type: "number", min: 0, max: 100, step: 0.5 },
        course
          ? {
              name: "departmentId",
              label: "Diploma",
              type: "select",
              required: true,
              wide: true,
              options: departmentOptions,
              hint: "Moving a course to another diploma removes it from its current sections.",
            }
          : {
              name: "departmentIds",
              label: "Diplomas",
              type: "checkboxes",
              required: true,
              wide: true,
              options: departmentOptions,
            },
      ]}
      initialValues={
        course
          ? course
          : { departmentIds: defaultDepartmentId ? [defaultDepartmentId] : [], fee: 0, discountRate: 0 }
      }
      submitLabel={course ? "Save" : "Add course"}
      onSubmit={(values) =>
        course
          ? universityAction("put", `/courses/${course.id}`, values)
          : universityAction("post", "/courses", values)
      }
    />
  );
}

export function CopyCourseDialog({
  course,
  departments,
  ...props
}: DialogProps & { course: Course; departments: Department[] }) {
  return (
    <FormDialog
      {...props}
      title={`Add ${course.code} to another diploma`}
      description="The copy keeps the code, credit hours, fees and assessment scheme."
      fields={[
        {
          name: "departmentId",
          label: "Diploma",
          type: "select",
          required: true,
          options: departments
            .filter((d) => d.id !== course.departmentId)
            .map((d) => ({ value: d.id, label: `${d.code} - ${d.name}` })),
        },
      ]}
      submitLabel="Add to diploma"
      onSubmit={(values) => universityAction("post", `/courses/${course.id}/copy`, values)}
    />
  );
}

export function ExtraFeeDialog({ courseId, fee, ...props }: DialogProps & { courseId: number; fee?: ExtraFee }) {
  return (
    <FormDialog
      {...props}
      title={fee ? "Edit fee" : "Add fee"}
      description="An extra charge on top of the course fee, e.g. Uniform Fee."
      fields={[
        { name: "name", label: "Fee name", required: true, placeholder: "e.g. Uniform Fee" },
        { name: "amount", label: "Amount (Rs.)", type: "number", required: true, min: 1 },
      ]}
      initialValues={fee}
      submitLabel={fee ? "Save" : "Add fee"}
      onSubmit={(values) =>
        fee
          ? universityAction("put", `/courses/${courseId}/fees/${fee.id}`, values)
          : universityAction("post", `/courses/${courseId}/fees`, values)
      }
    />
  );
}

type BatchProgram = Pick<Department, "id" | "code" | "name" | "type" | "durationCount" | "durationUnit">;

/** A program's saved timeframe, or the one being typed for a program that has none. */
function timeframeOf(program: BatchProgram | undefined, values: Record<string, FieldValue>) {
  const count = Number(program?.durationCount ?? values.durationCount);
  const unit = (program?.durationUnit ?? values.durationUnit) as DurationUnit | "" | null | undefined;
  return program && unit && Number.isInteger(count) && count >= 1 && count <= MAX_DURATION ? { count, unit } : null;
}

/** The batch's last day; "" until the program, its timeframe and the start date are known. */
function batchEnd(program: BatchProgram | undefined, values: Record<string, FieldValue>) {
  const start = String(values.startsOn ?? "");
  const timeframe = timeframeOf(program, values);
  // A year being typed is 0002, 0020... before it is 2027.
  return timeframe && isDay(start) && start >= "2000-01-01" ? endOfDuration(start, timeframe.count, timeframe.unit) : "";
}

/** Offer a program (a new batch): pick it and a start date, and its timeframe sets the end date. */
const REGISTER_BY = { name: "registerBy", label: "Last day to register", type: "date" as const, required: true };

export function AddProgramBatchDialog({
  programs,
  programId,
  ...props
}: DialogProps & {
  programs: BatchProgram[];
  /** Picked at first, e.g. on that program's page. */
  programId?: number;
}) {
  const programOf = (values: Record<string, FieldValue>) => programs.find((p) => p.id === Number(values.departmentId));
  const hasTimeframe = (values: Record<string, FieldValue>) => {
    const program = programOf(values);
    return !program || Boolean(program.durationCount && program.durationUnit);
  };
  const groups = [...PROGRAM_TYPES.map((type) => ({ type, label: PROGRAM_TYPE_LABELS[type] as string })), { type: null, label: "Other" }];
  return (
    <FormDialog
      {...props}
      title="Add batch"
      description="It starts with Section A and all the program's courses."
      derive={(typed, changed) => {
        const values: Record<string, FieldValue> = { ...typed, endsOn: batchEnd(programOf(typed), typed) };
        const start = String(values.startsOn ?? "");
        return changed !== "registerBy" && isDay(start) ? { ...values, registerBy: defaultRegisterBy(start, String(values.endsOn)) } : values;
      }}
      fields={[
        {
          name: "departmentId",
          label: "Program",
          type: "select",
          required: true,
          placeholder: "Select a program…",
          options: groups.flatMap(({ type, label }) =>
            programs.filter((p) => p.type === type).map((p) => ({ value: p.id, label: `${p.code} - ${p.name}`, group: label })),
          ),
        },
        {
          name: "durationCount",
          label: "Timeframe",
          type: "number",
          nullable: true,
          required: true,
          min: 1,
          max: MAX_DURATION,
          placeholder: "e.g. 6",
          hidden: hasTimeframe,
          hint: "This program has none yet. It is saved for its next batches too.",
        },
        {
          name: "durationUnit",
          label: "Weeks or months",
          type: "select",
          required: true,
          placeholder: "Select…",
          hidden: hasTimeframe,
          options: DURATION_UNITS.map((u) => ({ value: u, label: DURATION_UNIT_LABELS[u] })),
        },
        {
          name: "startsOn",
          label: "Start date",
          type: "date",
          required: true,
          hint: (values) => {
            const [program, start] = [programOf(values), String(values.startsOn ?? "")];
            return program && isDay(start) && start >= "2000-01-01"
              ? `Its code will be ${batchPrefix(start, program.code)} and the next number.`
              : undefined;
          },
        },
        {
          name: "endsOn",
          label: "End date",
          type: "date",
          readOnly: true,
          hint: (values) => {
            const timeframe = timeframeOf(programOf(values), values);
            return timeframe
              ? `Set by the program's timeframe: ${formatDuration(timeframe.count, timeframe.unit)}.`
              : "Set by the program's timeframe.";
          },
        },
        { ...REGISTER_BY, hint: "Its students register for the courses themselves, from today until this day." },
      ]}
      initialValues={{ departmentId: programId ?? "" }}
      submitLabel="Add batch"
      onSubmit={({ endsOn: _, ...values }) => universityAction("post", "/program-batches", values)}
    />
  );
}

/** Change a batch's dates, e.g. when it starts late or runs over. A new start date moves the end date with it. */
export function EditProgramBatchDialog({ batch, program, ...props }: DialogProps & { batch: ProgramBatch; program?: BatchProgram }) {
  return (
    <FormDialog
      {...props}
      title={`Edit batch ${batch.name}`}
      description="Its code stays the same."
      derive={(values, changed) => (changed === "startsOn" ? { ...values, endsOn: batchEnd(program, values) || values.endsOn } : values)}
      fields={[
        { name: "startsOn", label: "Start date", type: "date", required: true },
        {
          name: "endsOn",
          label: "End date",
          type: "date",
          required: true,
          hint: (values) => {
            const timeframe = timeframeOf(program, values);
            const usual = batchEnd(program, values);
            return timeframe && usual && usual !== values.endsOn
              ? `The program's timeframe is ${formatDuration(timeframe.count, timeframe.unit)}, to ${formatDay(usual)}.`
              : undefined;
          },
        },
        { ...REGISTER_BY, hint: "Its students can register for the courses until this day." },
      ]}
      initialValues={batch}
      onSubmit={(values) => universityAction("put", `/program-batches/${encodeURIComponent(batch.name)}`, values)}
    />
  );
}

/** A yearly batch every program shares. */
export function BatchDialog({ batch, ...props }: DialogProps & { batch?: BatchDetail }) {
  return (
    <FormDialog
      {...props}
      title={batch ? `Edit batch ${batch.name}` : "Add batch"}
      description={
        batch
          ? "Renaming moves its sections and students. Changing the year changes which diploma they study."
          : "Every diploma gets Sections A and B in the new batch."
      }
      fields={[
        { name: "name", label: "Batch name", required: true, placeholder: "e.g. 2027 or Spring-27" },
        { name: "year", label: "Intake year", type: "number", required: true, min: 2000, max: 2100 },
      ]}
      initialValues={batch ? { name: batch.name, year: batch.year } : { year: new Date().getFullYear() }}
      submitLabel={batch ? "Save" : "Add batch"}
      onSubmit={(values: Record<string, FieldValue>) =>
        batch
          ? universityAction("put", `/batches/${encodeURIComponent(batch.name)}`, values)
          : universityAction("post", "/batches", values)
      }
    />
  );
}
