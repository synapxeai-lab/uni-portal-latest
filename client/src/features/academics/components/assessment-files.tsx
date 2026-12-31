import { useRef, useState } from "react";
import { Download, Paperclip, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";

import { MAX_ASSESSMENT_FILES } from "@portal/shared/files/assessment-files";
import { UPLOAD_ACCEPT_ATTRIBUTE, validateFileBatch } from "@portal/shared/files/validation";

import { formatFileSize } from "@/components/files/format";
import { FILE_ICON_BY_CATEGORY, getFileIconCategory } from "@/components/files/icons";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/utils";

import { universityAction } from "../api";
import { runAction } from "./ui";

/** A file kept with a marks item: the assessment's own, or (with an enrollmentId) a student's checked paper. */
export interface AssessmentFile {
  id: string;
  enrollmentId: number | null;
  fileName: string;
  mimeType: string;
  size: number;
}

/** One file: its name opens it in a new tab, with a download button and optional extra actions. */
export function AssessmentFileRow({
  file,
  url,
  children,
}: {
  file: Pick<AssessmentFile, "fileName" | "mimeType" | "size">;
  url: string;
  children?: React.ReactNode;
}) {
  const Icon = FILE_ICON_BY_CATEGORY[getFileIconCategory(file.mimeType)];
  return (
    <div className="flex min-w-0 items-center gap-2 text-sm">
      <Icon className="size-4 shrink-0 text-primary" aria-hidden />
      <a href={url} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate font-medium hover:underline">
        {file.fileName}
      </a>
      <span className="shrink-0 text-xs text-muted-foreground">{formatFileSize(file.size)}</span>
      <span className="ml-auto flex shrink-0 items-center">
        <Button size="icon" variant="ghost" className="size-7" asChild>
          <a href={`${url}?download=1`} aria-label={`Download ${file.fileName}`}>
            <Download />
          </a>
        </Button>
        {children}
      </span>
    </div>
  );
}

/** Opens a student's file panel; shows how many files their paper has. */
export function FilesToggle({ count, open, label, onClick }: { count: number; open: boolean; label: string; onClick: () => void }) {
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      aria-expanded={open}
      aria-label={`${label} (${count} attached)`}
      title={label}
      className={cn("h-8 gap-1 px-2", count > 0 ? "text-primary" : "text-muted-foreground", open && "bg-accent")}
      onClick={onClick}
    >
      <Paperclip /> {count > 0 ? count : null}
    </Button>
  );
}

/** Attach, open and remove the files of one assessment or one student's paper. Uploads right away. */
export function AssessmentFilePanel({
  assessmentId,
  enrollmentId = null,
  files,
  hint,
}: {
  assessmentId: number;
  enrollmentId?: number | null;
  files: AssessmentFile[];
  hint: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState<AssessmentFile | null>(null);
  const url = `/marks/assessments/${assessmentId}/files`;

  async function upload(picked: File[]) {
    if (picked.length === 0) return;
    const [problem] = validateFileBatch(picked);
    if (problem) return void toast.error(problem.message);
    const body = new FormData();
    if (enrollmentId !== null) body.append("enrollmentId", String(enrollmentId));
    for (const file of picked) body.append("files", file);
    setUploading(true);
    await runAction(universityAction("post", url, body));
    setUploading(false);
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 p-3 text-left">
      {files.map((file) => (
        <AssessmentFileRow key={file.id} file={file} url={`/api${url}/${file.id}`}>
          <Button size="icon" variant="ghost" className="size-7" aria-label={`Remove ${file.fileName}`} onClick={() => setRemoving(file)}>
            <Trash2 />
          </Button>
        </AssessmentFileRow>
      ))}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <input
          ref={input}
          type="file"
          multiple
          hidden
          accept={UPLOAD_ACCEPT_ATTRIBUTE}
          aria-label="Files to attach"
          onChange={(e) => {
            const picked = [...(e.target.files ?? [])];
            e.target.value = "";
            void upload(picked);
          }}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={uploading || files.length >= MAX_ASSESSMENT_FILES}
          onClick={() => input.current?.click()}
        >
          <Upload /> {uploading ? "Uploading…" : "Attach files"}
        </Button>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </div>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Remove this file?"
        description={removing ? `${removing.fileName} is deleted for good.` : ""}
        confirmLabel="Remove"
        destructive
        onConfirm={async () => {
          await runAction(universityAction("delete", `${url}/${removing!.id}`));
          setRemoving(null);
        }}
      />
    </div>
  );
}
