import { useState } from "react";
import { ChevronLeft, ChevronRight, Download, RotateCw, ZoomIn, ZoomOut } from "lucide-react";

import { STUDENT_DOCUMENT_LABELS } from "@portal/shared/files/student-documents";

import { ClassicModal } from "@/components/classic/classic";
import { formatFileSize } from "@/components/files/format";
import { Button } from "@/components/ui/button";

import type { StudentDocument } from "./people-dialogs";

const ZOOMS = [1, 1.5, 2, 3];

/** One document at full size, with the student's others a step away (buttons or arrow keys). Images zoom and rotate; PDFs use the browser's own viewer. */
export function DocumentViewer({
  urlFor,
  documents,
  openId,
  onOpen,
  onClose,
}: {
  urlFor: (documentId: string) => string;
  documents: StudentDocument[];
  openId: string | null;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const index = documents.findIndex((d) => d.id === openId);
  const document = documents[index];
  const step = (by: number) => {
    const next = documents[index + by];
    if (next) onOpen(next.id);
  };
  return (
    <ClassicModal open={Boolean(document)} onClose={onClose} width={960} centered title={document ? STUDENT_DOCUMENT_LABELS[document.type] : null}>
      {document ? (
        <div
          className="flex min-h-0 flex-1 flex-col"
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") step(-1);
            if (e.key === "ArrowRight") step(1);
          }}
        >
          {/* Keyed: zoom and rotation start over with each document. */}
          <FilePreview key={document.id} file={document} label={STUDENT_DOCUMENT_LABELS[document.type]} url={urlFor(document.id)} />
          <div className="mt-3 flex items-center justify-between gap-3">
            <Button variant="outline" size="sm" disabled={index === 0} onClick={() => step(-1)}>
              <ChevronLeft /> Previous
            </Button>
            <span className="text-sm text-muted-foreground">
              {index + 1} of {documents.length}
            </span>
            <Button variant="outline" size="sm" disabled={index === documents.length - 1} onClick={() => step(1)}>
              Next <ChevronRight />
            </Button>
          </div>
        </div>
      ) : null}
    </ClassicModal>
  );
}

/** An image to zoom and rotate, or a PDF in the browser's own viewer. `url` also serves the download. */
export function FilePreview({ file, label, url }: { file: { fileName: string; mimeType: string; size: number }; label: string; url: string }) {
  const [zoom, setZoom] = useState(0);
  const [turns, setTurns] = useState(0);
  const isImage = file.mimeType.startsWith("image/");
  const scale = ZOOMS[zoom];
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 truncate max-[560px]:basis-full text-sm text-muted-foreground" title={file.fileName}>
          {file.fileName} · {formatFileSize(file.size)}
        </span>
        {isImage ? (
          <>
            <Button variant="outline" size="icon" aria-label="Zoom out" disabled={zoom === 0} onClick={() => setZoom(zoom - 1)}>
              <ZoomOut />
            </Button>
            <Button variant="outline" size="icon" aria-label="Zoom in" disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom(zoom + 1)}>
              <ZoomIn />
            </Button>
            <Button variant="outline" size="icon" aria-label="Rotate" onClick={() => setTurns(turns + 1)}>
              <RotateCw />
            </Button>
          </>
        ) : null}
        <Button variant="outline" size="icon" asChild>
          <a href={`${url}?download=1`} aria-label="Download">
            <Download />
          </a>
        </Button>
      </div>
      <div className="h-[60vh] min-h-[220px] shrink overflow-auto rounded-md border border-border bg-muted">
        {isImage ? (
          // The box grows with the zoom, so every part of an enlarged image can be scrolled to.
          // It is a size container so an image on its side can swap its limits and still fit.
          <div
            className="flex items-center justify-center p-3 [container-type:size]"
            style={{ width: `${scale * 100}%`, height: `${scale * 100}%` }}
          >
            <img
              src={url}
              alt={label}
              className="shrink-0 object-contain"
              style={{
                transform: `rotate(${turns * 90}deg)`,
                maxWidth: turns % 2 ? "100cqh" : "100cqw",
                maxHeight: turns % 2 ? "100cqw" : "100cqh",
              }}
            />
          </div>
        ) : (
          <iframe src={url} title={label} className="h-full w-full" />
        )}
      </div>
    </>
  );
}
