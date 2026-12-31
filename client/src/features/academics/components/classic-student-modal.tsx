import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import {
  Alert,
  ClassicButton,
  ClassicModal,
  ModalActions,
} from "@/components/classic/classic";

import { universityAction, useDepartments, useProgrammeCategories, useUniversityQuery } from "../api";
import type { CreatedLogin, StudentRecord } from "./people-dialogs";
import { SectionTitle, STUDENT_FIELDS, type StudentFormValues, useStudentForm } from "./student-form-fields";
import {
  type DocumentDraft,
  type DocumentErrors,
  EMPTY_DOCUMENTS,
  StudentDocumentFields,
  validateDocuments,
  withDocuments,
} from "./student-document-fields";

/**
 * Add / Edit Student: an exact replica of the old University Portal's
 * StudentModal - a wide form in four sections (Personal, Academic, Previous
 * Education, Guardian) with inline validation, CNIC auto-dashes and a program,
 * batch and section pickers that narrow each other - plus
 * a Photo & Documents section (both CNIC images are required for new students).
 */

function toForm(student: StudentRecord | undefined): Partial<StudentFormValues> {
  if (!student) return {};
  return {
    ...Object.fromEntries(STUDENT_FIELDS.map((f) => [f, student[f as keyof StudentRecord] == null ? "" : String(student[f as keyof StudentRecord])])),
    // Students added before these fields existed have them empty.
    dob: student.dob ? student.dob.toISOString().slice(0, 10) : "",
  };
}

export function ClassicStudentModal({
  student,
  onClose,
  onLoginCreated,
}: {
  student?: StudentRecord;
  onClose: () => void;
  onLoginCreated?: (login: CreatedLogin) => void;
}) {
  const categories = useProgrammeCategories().data?.categories ?? [];
  const departments = useDepartments().data?.departments ?? [];
  const isEdit = Boolean(student);
  // Lists don't carry documents: an edited student's are read with their record.
  const detail = useUniversityQuery<{ student: StudentRecord }>(student ? `/students/${student.id}` : null);
  const [documents, setDocuments] = useState<DocumentDraft>(EMPTY_DOCUMENTS);
  const [documentErrors, setDocumentErrors] = useState<DocumentErrors>({});
  const [loading, setLoading] = useState(false);
  const [apiErr, setApiErr] = useState("");
  const details = useStudentForm({
    initial: toForm(student),
    categories,
    office: { departments },
    defaultProgramme: isEdit ? "" : categories[0]?.key,
    onEdit: () => setApiErr(""),
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const values = details.validated();
    const docErrs = validateDocuments(documents, isEdit);
    setDocumentErrors(docErrs);
    if (!values || Object.keys(docErrs).length) return;
    setLoading(true);
    setApiErr("");
    const payload = withDocuments(values, documents);
    const result = student
      ? await universityAction<{ student: StudentRecord; message?: string }>("put", `/students/${student.id}`, payload)
      : await universityAction<{ student: StudentRecord; login?: CreatedLogin | null }>("post", "/students", payload);
    setLoading(false);
    if (result.status !== "success") {
      details.showErrors(result.fieldErrors);
      return setApiErr(result.message || "Something went wrong. Please try again.");
    }
    const { login, message } = result.data as { login?: CreatedLogin | null; message?: string };
    if (login) onLoginCreated?.(login);
    else toast.success(student && values.batch !== student.batch && message ? message : `Student ${values.name} ${isEdit ? "updated" : "added"} successfully.`);
    onClose();
  }

  return (
    <ClassicModal open onClose={onClose} title={isEdit ? "Edit Student" : "Add Student"} width={980} centered>
      {apiErr ? <Alert>{apiErr}</Alert> : null}
      <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="grid min-h-0 flex-1 grid-cols-3 gap-x-4 overflow-y-auto overscroll-contain pb-0 pl-[2px] pr-2 pt-[2px] max-[900px]:grid-cols-2 max-[560px]:grid-cols-1">
          {details.fields}
          <SectionTitle>Photo &amp; Documents</SectionTitle>
          <StudentDocumentFields
            studentId={student?.id}
            existing={detail.data?.student.documents ?? []}
            draft={documents}
            errors={documentErrors}
            disabled={loading}
            onChange={(next) => {
              setDocuments(next);
              setDocumentErrors({});
              setApiErr("");
            }}
          />
        </div>

        <ModalActions className="shrink-0">
          <ClassicButton variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </ClassicButton>
          <ClassicButton type="submit" disabled={loading}>
            {loading ? "Saving…" : isEdit ? "Save Changes" : "Add Student"}
          </ClassicButton>
        </ModalActions>
      </form>
    </ClassicModal>
  );
}
