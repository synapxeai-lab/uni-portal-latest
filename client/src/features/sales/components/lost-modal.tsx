import { useState, type FormEvent } from "react";

import { LOST_REASONS } from "@portal/shared/sales/leads";

import { ClassicButton, ClassicModal, FieldError, FormGroup, FormLabel, ModalActions } from "@/components/classic/classic";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { runAction } from "@/features/academics/components/ui";

import { type Lead, salesAction } from "../api";

/** Asks why before a lead is marked lost. */
export function LostModal({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [other, setOther] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const linkOpen = lead.admissionForm && ["OPEN", "RETURNED", "SUBMITTED"].includes(lead.admissionForm.status);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!reason) return setError("Choose why the lead was lost");
    setSaving(true);
    const lostReason = reason === "Other" && other.trim() ? other.trim() : reason;
    const saved = await runAction(salesAction("put", `/leads/${lead.id}/stage`, { stage: "LOST", lostReason }), `${lead.studentName} marked as lost.`);
    setSaving(false);
    if (saved) onClose();
  }

  return (
    <ClassicModal open onClose={onClose} title="Mark as Lost" width={440}>
      <form onSubmit={submit}>
        <p className="mb-4 text-sm text-mid-foreground">
          Why did {lead.studentName} not go ahead?
          {linkOpen ? " Their admission link stops working." : ""} You can reopen the lead later.
        </p>
        <FormGroup>
          <FormLabel htmlFor="lost-reason" required>
            Reason
          </FormLabel>
          <Select
            id="lost-reason"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setError("");
            }}
          >
            <option value="">Select a reason…</option>
            {LOST_REASONS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </Select>
          <FieldError>{error}</FieldError>
        </FormGroup>
        {reason === "Other" ? (
          <FormGroup>
            <FormLabel htmlFor="lost-other">What happened?</FormLabel>
            <Input id="lost-other" value={other} onChange={(e) => setOther(e.target.value)} maxLength={200} />
          </FormGroup>
        ) : null}
        <ModalActions>
          <ClassicButton variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </ClassicButton>
          <ClassicButton type="submit" variant="danger" disabled={saving}>
            Mark as Lost
          </ClassicButton>
        </ModalActions>
      </form>
    </ClassicModal>
  );
}
