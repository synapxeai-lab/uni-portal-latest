import { useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";

import { ADMISSION_LINK_DAYS, whatsappNumber } from "@portal/shared/sales/leads";

import { ClassicButton, ClassicModal, ModalActions } from "@/components/classic/classic";
import { DateTimeText } from "@/components/ui/date-time-text";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";

import { type Lead, salesAction } from "../api";

/** Creates the parent's private link and shows it once, ready to copy or send on WhatsApp. */
export function AdmissionLinkModal({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const { copy, copied } = useCopyToClipboard();
  const [link, setLink] = useState<{ token: string; expiresAt: Date } | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const replaces = lead.admissionForm && ["OPEN", "RETURNED"].includes(lead.admissionForm.status);

  async function create() {
    setCreating(true);
    setError("");
    const result = await salesAction<{ token: string; expiresAt: Date }>("post", `/leads/${lead.id}/admission-link`);
    setCreating(false);
    if (result.status === "success" && result.data) setLink(result.data);
    else setError(result.status === "error" ? result.message : "Something went wrong. Please try again.");
  }

  // After the #, so the token never reaches a server log.
  const url = link ? `${window.location.origin}/admission#${link.token}` : "";
  const message = `Assalam-o-Alaikum! Please fill in the EITHM admission form for ${lead.studentName} using this private link:\n${url}\nThe link works for ${ADMISSION_LINK_DAYS} days. Please keep the CNIC images ready.`;

  return (
    <ClassicModal open onClose={onClose} title="Admission Link" width={500}>
      {link ? (
        <>
          <p className="mb-3 text-sm text-mid-foreground">
            Send this to the family of <strong>{lead.studentName}</strong>. Anyone with the link can fill in the form, so share it only with them. It is shown only
            this once; you can make a new one at any time.
          </p>
          <p data-testid="admission-link" className="select-all break-all rounded-md border border-border bg-muted px-3 py-2 font-mono text-[0.8rem]">
            {url}
          </p>
          <p className="mt-2 text-[0.78rem] text-muted-foreground">
            Works until <DateTimeText value={link.expiresAt} />
          </p>
          <div className="mt-5 flex flex-wrap gap-3 max-[480px]:flex-col">
            <ClassicButton className="flex-1" onClick={() => copy(url, "Link copied")}>
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />} Copy link
            </ClassicButton>
            <a
              href={`https://wa.me/${whatsappNumber(lead.phone)}?text=${encodeURIComponent(message)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex flex-1 items-center justify-center gap-[0.45rem] rounded-md border border-border-strong bg-card px-5 py-[0.6rem] text-sm font-semibold text-mid-foreground transition-colors hover:border-gold hover:bg-gold-soft hover:text-primary"
            >
              <MessageCircle className="size-4" aria-hidden /> Share on WhatsApp
            </a>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm leading-relaxed text-mid-foreground">
            This creates a private link where {lead.studentName} or a parent fills in the admission form and uploads documents. It works for {ADMISSION_LINK_DAYS}{" "}
            days.
            {replaces ? " The link you sent earlier will stop working." : lead.stage !== "FORM_SENT" ? " The lead moves to Form sent." : ""}
          </p>
          {error ? (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <ModalActions>
            <ClassicButton variant="outline" onClick={onClose} disabled={creating}>
              Cancel
            </ClassicButton>
            <ClassicButton onClick={() => void create()} disabled={creating}>
              {creating ? "Creating…" : "Create link"}
            </ClassicButton>
          </ModalActions>
        </>
      )}
    </ClassicModal>
  );
}
