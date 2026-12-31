import { useState, type ChangeEvent, type ReactNode } from "react";

import { batchStatus } from "@portal/shared/academics/programs";
import { formatDay, instituteToday } from "@portal/shared/sales/dates";

import { FieldError, FieldHint, FormLabel, inputErrorClass } from "@/components/classic/classic";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";

import type { Department } from "../types";

/**
 * A student's details in four sections (Personal, Academic, Previous
 * Education, Guardian) with inline validation and CNIC auto-dashes. Shared by
 * the Add / Edit Student form, the parent's admission form and its review.
 */

export const STUDENT_FIELDS = [
  "name", "rollNo", "email", "programme", "batch", "section", "cnic", "phone", "address", "dob", "gender",
  "lastQualification", "passingYear", "grade", "university",
  "guardianName", "guardianContact", "guardianCnic", "guardianRelationship", "guardianEmail",
] as const;
type Field = (typeof STUDENT_FIELDS)[number];
/** What only the office fills in: families don't know them. */
const OFFICE_FIELDS: Field[] = ["rollNo", "batch", "section"];
export type StudentFormValues = Record<Field, string>;

const GENDERS = [
  ["MALE", "Male"],
  ["FEMALE", "Female"],
  ["OTHER", "Other"],
] as const;
const GUARDIAN_RELATIONSHIPS = ["Father", "Mother", "Brother", "Sister", "Uncle", "Aunt", "Grandparent", "Spouse", "Other"];
// Keep a value that isn't one of the options (e.g. set through the API) selectable.
const withCurrent = (options: string[], value: string) => (value && !options.includes(value) ? [value, ...options] : options);

const CNIC_FIELDS: Field[] = ["cnic", "guardianCnic"];
/** Inserts the dashes as digits are typed: 6110112345671 -> 61101-1234567-1. */
const formatCnic = (value: string) => {
  const digits = value.replace(/\D/g, "").slice(0, 13);
  return [digits.slice(0, 5), digits.slice(5, 12), digits.slice(12)].filter(Boolean).join("-");
};
const CNIC_RE = /^\d{5}-\d{7}-\d$/;
const EMAIL_RE = /\S+@\S+\.\S+/;

function validate(form: StudentFormValues, today: string, maxPassingYear: number) {
  const e: Partial<Record<Field, string>> = {};
  if (!form.name.trim()) e.name = "Student name is required";
  if (!form.rollNo.trim()) e.rollNo = "Roll number is required";
  if (!form.email.trim()) e.email = "Email is required";
  else if (!EMAIL_RE.test(form.email)) e.email = "Invalid email address";
  if (!form.batch) e.batch = "Batch is required";
  if (!form.section.trim()) e.section = "Section is required";
  if (!CNIC_RE.test(form.cnic.trim())) e.cnic = "CNIC must be in format 12345-1234567-1";
  if (!form.phone.trim()) e.phone = "Phone number is required";
  if (!form.address.trim()) e.address = "Address is required";
  if (!form.dob) e.dob = "Date of birth is required";
  else if (form.dob >= today) e.dob = "Enter a valid date of birth";
  if (!form.gender) e.gender = "Gender is required";
  if (!form.lastQualification.trim()) e.lastQualification = "Last qualification is required";
  const year = Number(form.passingYear);
  if (!form.passingYear.trim()) e.passingYear = "Passing year is required";
  else if (!Number.isInteger(year) || year < 1950 || year > maxPassingYear) e.passingYear = "Enter a valid passing year";
  if (!form.grade.trim()) e.grade = "Grade is required";
  if (!form.university.trim()) e.university = "Board / university is required";
  if (!form.guardianName.trim()) e.guardianName = "Guardian name is required";
  if (!form.guardianRelationship) e.guardianRelationship = "Guardian relationship is required";
  if (!form.guardianContact.trim()) e.guardianContact = "Guardian contact is required";
  if (!form.guardianEmail.trim()) e.guardianEmail = "Guardian email is required";
  else if (!EMAIL_RE.test(form.guardianEmail)) e.guardianEmail = "Invalid email address";
  if (!CNIC_RE.test(form.guardianCnic.trim())) e.guardianCnic = "Guardian CNIC must be in format 12345-1234567-1";
  return e;
}

/** .form-section-title: a full-width uppercase heading with a rule under it. */
export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h3 className="col-span-full mb-[0.85rem] mt-3 border-b border-border pb-[0.4rem] text-[0.8rem] font-extrabold uppercase tracking-[0.06em] text-mid-foreground first:mt-0">
      {children}
    </h3>
  );
}


interface StudentFormOptions {
  initial: Partial<StudentFormValues>;
  categories: { key: string; label: string }[];
  /** The office also sets the roll no, program, batch and section; leave out on the parent's form, which doesn't ask for them. */
  office?: { departments: Department[] };
  /** Used while none is chosen. */
  defaultProgramme?: string;
  busy?: boolean;
  idPrefix?: string;
  /** Called on every change, e.g. to clear a server error. */
  onEdit?: () => void;
}

/** The form's state and its fields, to place inside a three-column grid. */
export function useStudentForm({ initial, categories, office, defaultProgramme = "", busy, idPrefix = "student", onEdit }: StudentFormOptions) {
  const [form, setForm] = useState<StudentFormValues>(
    () => ({ ...Object.fromEntries(STUDENT_FIELDS.map((f) => [f, ""])), ...initial }) as StudentFormValues,
  );
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const today = new Date().toISOString().slice(0, 10);
  const maxPassingYear = new Date().getFullYear() + 1;
  const programme = form.programme || defaultProgramme;
  const departments = office?.departments ?? [];
  const programOf = (batch: string) => departments.find((d) => d.batches.some((b) => b.name === batch));
  // The office picks a program, which decides the main programme. The program
  // itself isn't saved: the batch says which one it is.
  const [chosenProgram, setChosenProgram] = useState("");
  const program = departments.find((d) => String(d.id) === chosenProgram) ?? programOf(form.batch);
  // A student from before programs had their own batches; they keep theirs until moved.
  const fromYearly = Boolean(office && initial.batch && departments.length && !programOf(initial.batch));
  const yearly = fromYearly && !program;

  // Section letters the batch has in any of the programme's programs, e.g. ["A", "B"]
  // (a yearly batch moves through all of them with the same letter).
  const sectionsFor = (prog: string, batch: string) =>
    [
      ...new Set(
        departments
          .filter((d) => d.category === prog)
          .flatMap((d) => d.sections.filter((s) => s.batch === batch).map((s) => s.label)),
      ),
    ].sort((a, b) => a.localeCompare(b));
  const sectionOptions = sectionsFor(programme, form.batch);
  // Keep a student's current section listed even if it no longer exists.
  if (form.section && !sectionOptions.includes(form.section)) sectionOptions.unshift(form.section);
  const openBatches = (of: Department | undefined) => (of?.batches ?? []).filter((b) => batchStatus(b.startsOn, b.endsOn) !== "FINISHED");
  const batchOptions: [string, string][] = openBatches(program).map((b) => [b.name, b.name]);
  if (form.batch && !batchOptions.some(([name]) => name === form.batch)) batchOptions.unshift([form.batch, form.batch]);
  const chosenBatch = program?.batches.find((b) => b.name === form.batch);
  const leaving = initial.batch && form.batch !== initial.batch ? programOf(initial.batch)?.batches.find((b) => b.name === initial.batch) : undefined;

  /** Picks a program, and its batch and section where there is only one. */
  const placeIn = (next: Department | undefined, batchName?: string) => {
    if (!next) {
      // Back to the yearly batch they came from.
      setForm((prev) => ({ ...prev, programme: initial.programme ?? "", batch: initial.batch ?? "", section: initial.section ?? "" }));
      return;
    }
    const open = openBatches(next);
    const batch = batchName ?? (open.length === 1 ? open[0].name : "");
    const sections = sectionsFor(next.category, batch);
    setForm((prev) => ({
      ...prev,
      programme: next.category,
      batch,
      section: sections.length === 1 ? sections[0] : sections.includes(prev.section) ? prev.section : "",
    }));
    setErrors((prev) => ({ ...prev, programme: "", batch: "", section: "" }));
    onEdit?.();
  };

  const onChange = (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const name = e.target.name as Field;
    const value = CNIC_FIELDS.includes(name) ? formatCnic(e.target.value) : e.target.value;
    if (name === "batch") {
      if (program) setChosenProgram(String(program.id));
      return placeIn(program, value);
    }
    setForm((prev) => ({ ...prev, programme: prev.programme || programme, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: "" }));
    onEdit?.();
  };

  /** The trimmed values, or null after showing what's wrong. */
  function validated(): Record<string, string> | null {
    const filled = { ...form, programme };
    const found = validate(filled, today, maxPassingYear);
    if (office && !program && !yearly) {
      found.programme = "Program is required";
      delete found.batch;
      delete found.section;
    } else if (!programme) found.programme = "Programme is required";
    if (!office) for (const name of OFFICE_FIELDS) delete found[name];
    setErrors(found);
    if (Object.keys(found).length) return null;
    return Object.fromEntries(
      Object.entries(filled)
        .filter(([name]) => office || !OFFICE_FIELDS.includes(name as Field))
        .map(([name, value]) => [name, value.trim()]),
    );
  }

  /** Shows the server's own messages beside their fields. */
  function showErrors(fieldErrors: Partial<Record<string, string[]>> | undefined) {
    setErrors(Object.fromEntries(Object.entries(fieldErrors ?? {}).map(([name, messages]) => [name, messages?.[0]])));
  }

  const text = (name: Field, label: string, placeholder?: string, extra?: Partial<React.ComponentProps<"input">>) => (
    <div className="mb-[1.1rem]">
      <FormLabel htmlFor={`${idPrefix}-${name}`} required>
        {label}
      </FormLabel>
      <Input
        id={`${idPrefix}-${name}`}
        name={name}
        type="text"
        value={form[name]}
        onChange={onChange}
        placeholder={placeholder}
        autoComplete="off"
        disabled={busy}
        className={cn(errors[name] && inputErrorClass)}
        {...extra}
      />
      <FieldError>{errors[name]}</FieldError>
    </div>
  );

  const select = (name: Field, label: string, options: [string, string][], placeholder: string, extra?: ReactNode, disabled?: boolean) => (
    <div className="mb-[1.1rem]">
      <FormLabel htmlFor={`${idPrefix}-${name}`} required>
        {label}
      </FormLabel>
      <Select
        id={`${idPrefix}-${name}`}
        name={name}
        value={name === "programme" ? programme : form[name]}
        onChange={onChange}
        disabled={disabled || busy}
        className={cn(errors[name] && inputErrorClass)}
      >
        <option value="">{placeholder}</option>
        {options.map(([value, optionLabel]) => (
          <option key={value} value={value}>
            {optionLabel}
          </option>
        ))}
      </Select>
      {extra}
      <FieldError>{errors[name]}</FieldError>
    </div>
  );

  const fields = (
    <>
      <SectionTitle>Personal Details</SectionTitle>
      {text("name", "Student Name", "e.g. Ahmed Raza")}
      {text("email", "Student Email", "student@example.com", { type: "email" })}
      {text("phone", "Phone No", "e.g. 0300-1234567")}
      {text("cnic", "CNIC", "e.g. 61101-1234567-1", { inputMode: "numeric", maxLength: 15 })}
      {text("dob", "Date of Birth", undefined, { type: "date", max: today })}
      {select("gender", "Gender", GENDERS.map(([k, l]) => [k, l]), "Select gender…")}
      <div className="col-span-full">{text("address", "Address", "e.g. House 12, Street 4, F-8, Islamabad")}</div>

      <SectionTitle>Academic Details</SectionTitle>
      {office ? text("rollNo", "Roll No", "e.g. CS-2021-045") : null}
      {office ? (
        <div className="mb-[1.1rem]">
          <FormLabel htmlFor={`${idPrefix}-program`} required>
            Program
          </FormLabel>
          <Select
            id={`${idPrefix}-program`}
            value={program ? String(program.id) : ""}
            onChange={(e) => {
              setChosenProgram(e.target.value);
              placeIn(departments.find((d) => String(d.id) === e.target.value));
            }}
            disabled={busy}
            className={cn(errors.programme && inputErrorClass)}
          >
            <option value="" disabled={!fromYearly}>
              {fromYearly ? "Yearly batch (no single program)" : "Select a program…"}
            </option>
            {categories.map((c) => (
              <optgroup key={c.key} label={c.label}>
                {departments
                  .filter((d) => d.category === c.key)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} - {d.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </Select>
          {!program && !yearly && form.programme ? (
            <FieldHint>Asked for: {categories.find((c) => c.key === form.programme)?.label ?? form.programme}</FieldHint>
          ) : null}
          <FieldError>{errors.programme}</FieldError>
        </div>
      ) : (
        select(
          "programme",
          "Programme",
          categories.map((c) => [c.key, c.label]),
          "Select a programme…",
        )
      )}
      {office
        ? select(
            "batch",
            "Batch",
            batchOptions,
            program || yearly ? "Select a batch…" : "Select a program first",
            <>
              {program && batchOptions.length === 0 ? (
                <FieldHint>{program.name} has no batch to join. Add one on the Batches page first.</FieldHint>
              ) : null}
              {chosenBatch ? (
                <FieldHint>
                  {formatDay(chosenBatch.startsOn)} to {formatDay(chosenBatch.endsOn)}
                </FieldHint>
              ) : null}
              {chosenBatch && chosenBatch.registerBy < instituteToday() ? (
                <FieldHint>
                  Course registration for this batch closed on {formatDay(chosenBatch.registerBy)}. Edit the batch to reopen it.
                </FieldHint>
              ) : null}
              {leaving && batchStatus(leaving.startsOn, leaving.endsOn) !== "FINISHED" && form.batch ? (
                <FieldHint>Saving removes the courses they registered for in {leaving.name}.</FieldHint>
              ) : null}
            </>,
            yearly || batchOptions.length === 0,
          )
        : null}
      {office
        ? select(
            "section",
            "Section",
            sectionOptions.map((label) => [label, `Section ${label}`]),
            form.batch ? "Select a section…" : "Select a batch first",
            form.batch && sectionOptions.length === 0 ? (
              <FieldHint>Batch {form.batch} has no sections yet. Add one on the Batches page.</FieldHint>
            ) : null,
            !form.batch || sectionOptions.length === 0,
          )
        : null}

      <SectionTitle>Previous Education</SectionTitle>
      {text("lastQualification", "Last Qualification", "e.g. Intermediate (FSc)")}
      {text("passingYear", "Passing Year", `e.g. ${maxPassingYear - 1}`, {
        type: "number",
        inputMode: "numeric",
        min: 1950,
        max: maxPassingYear,
      })}
      {text("grade", "Grade", "e.g. A or 85%")}
      {text("university", "Board / University", "e.g. FBISE Islamabad")}

      <SectionTitle>Guardian Details</SectionTitle>
      {text("guardianName", "Guardian Name", "e.g. Muhammad Khan")}
      {select(
        "guardianRelationship",
        "Guardian Relationship",
        withCurrent(GUARDIAN_RELATIONSHIPS, form.guardianRelationship).map((r) => [r, r]),
        "Select relationship…",
      )}
      {text("guardianContact", "Guardian Phone No", "e.g. 0301-1234567")}
      {text("guardianEmail", "Guardian Email", "guardian@example.com", { type: "email" })}
      {text("guardianCnic", "Guardian CNIC", "e.g. 61101-7654321-1", { inputMode: "numeric", maxLength: 15 })}
    </>
  );
  return { fields, validated, showErrors, name: form.name.trim() };
}

/** The grid the fields and documents are laid out in. */
export const studentFormGrid = "grid grid-cols-3 gap-x-4 max-[900px]:grid-cols-2 max-[560px]:grid-cols-1";
