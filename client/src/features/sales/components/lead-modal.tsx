import { useState, type ChangeEvent, type FormEvent } from "react";
import { toast } from "sonner";

import { instituteToday } from "@portal/shared/sales/dates";
import {
  CONTACT_RELATIONSHIPS,
  LEAD_SOURCE_LABELS,
  LEAD_SOURCES,
  LEAD_STAGE_LABELS,
  leadInputSchema,
  type LeadStage,
  phoneKey,
} from "@portal/shared/sales/leads";

import {
  Alert,
  ClassicButton,
  ClassicModal,
  FieldError,
  FieldHint,
  FormGroup,
  FormLabel,
  FormRow,
  inputErrorClass,
  ModalActions,
} from "@/components/classic/classic";
import { Input } from "@/components/ui/input";
import Link from "@/components/ui/link";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { queryString } from "@/features/academics/api";
import { cn } from "@/lib/utils";

import { type Lead, salesAction, useSalesOptions, useSalesQuery, useSalesUser } from "../api";
import { shortProgramme } from "./lead-display";

const FIELDS = ["studentName", "contactName", "contactRelationship", "phone", "email", "programme", "source", "enquiredOn", "notes"] as const;
type Field = (typeof FIELDS)[number] | "ownerId" | "nextFollowUpOn";

/** Other leads with this phone number. Siblings share a parent's number, so it warns rather than refuses. */
function SamePhone({ phone, except }: { phone: string; except?: number }) {
  const debounced = useDebouncedValue(phone, 400);
  const key = phoneKey(debounced);
  const { data } = useSalesQuery<{ leads: { id: number; studentName: string; stage: LeadStage; owner: { name: string } | null }[] }>(
    key.length >= 7 ? `/leads/same-phone${queryString({ phone: key, except })}` : null,
  );
  if (!data?.leads.length || key !== phoneKey(phone)) return null;
  return (
    <div role="status" className="mt-2 rounded-md border border-warning-border bg-warning-soft px-3 py-2 text-[0.78rem] text-warning">
      This number is already on {data.leads.length === 1 ? "a lead" : "other leads"}:
      <ul className="mt-1">
        {data.leads.map((l) => (
          <li key={l.id}>
            <Link href={`/sales/leads/${l.id}`} target="_blank" className="font-semibold underline">
              {l.studentName}
            </Link>{" "}
            · {LEAD_STAGE_LABELS[l.stage]} · {l.owner?.name ?? "No owner"}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LeadModal({ lead, onClose }: { lead?: Lead; onClose: () => void }) {
  const { programmes, team } = useSalesOptions();
  const user = useSalesUser();
  const today = instituteToday();
  const [form, setForm] = useState<Record<Field, string>>(() => ({
    ...(Object.fromEntries(FIELDS.map((f) => [f, lead?.[f] ?? ""])) as Record<(typeof FIELDS)[number], string>),
    enquiredOn: lead?.enquiredOn ?? today,
    ownerId: user.id,
    nextFollowUpOn: "",
  }));
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [apiErr, setApiErr] = useState("");
  const [saving, setSaving] = useState(false);

  const onChange = (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: "" }));
    setApiErr("");
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const { ownerId, nextFollowUpOn, ...values } = form;
    const parsed = leadInputSchema.safeParse(values);
    const found: Record<string, string> = {};
    for (const issue of parsed.error?.issues ?? []) found[String(issue.path[0])] ??= issue.message;
    if (nextFollowUpOn && nextFollowUpOn < today) found.nextFollowUpOn = "Follow-up date can't be in the past";
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    const result = lead
      ? await salesAction("put", `/leads/${lead.id}`, values)
      : await salesAction("post", "/leads", { ...values, ownerId, nextFollowUpOn: nextFollowUpOn || null });
    setSaving(false);
    if (result.status !== "success") {
      setErrors(Object.fromEntries(Object.entries(result.fieldErrors ?? {}).map(([name, messages]) => [name, messages?.[0]])));
      return setApiErr(result.message);
    }
    toast.success(lead ? "Lead updated." : `${values.studentName.trim()} added to leads.`);
    onClose();
  }

  const field = (name: Field, label: string, extra: React.ComponentProps<"input"> = {}) => (
    <FormGroup>
      <FormLabel htmlFor={`lead-${name}`} required={extra.required}>
        {label}
      </FormLabel>
      <Input
        id={`lead-${name}`}
        name={name}
        value={form[name]}
        onChange={onChange}
        autoComplete="off"
        disabled={saving}
        className={cn(errors[name] && inputErrorClass)}
        {...extra}
      />
      {name === "phone" ? <SamePhone phone={form.phone} except={lead?.id} /> : null}
      <FieldError>{errors[name]}</FieldError>
    </FormGroup>
  );
  const select = (name: Field, label: string, options: [string, string][], placeholder?: string, required?: boolean) => (
    <FormGroup>
      <FormLabel htmlFor={`lead-${name}`} required={required}>
        {label}
      </FormLabel>
      <Select id={`lead-${name}`} name={name} value={form[name]} onChange={onChange} disabled={saving} className={cn(errors[name] && inputErrorClass)}>
        {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </Select>
      <FieldError>{errors[name]}</FieldError>
    </FormGroup>
  );
  // An imported lead can have a relationship that isn't on the list.
  const relationships: string[] = [...CONTACT_RELATIONSHIPS];
  if (form.contactRelationship && !relationships.includes(form.contactRelationship)) relationships.unshift(form.contactRelationship);

  return (
    <ClassicModal open onClose={onClose} title={lead ? "Edit Lead" : "Add Lead"} width={640} centered>
      {apiErr ? <Alert>{apiErr}</Alert> : null}
      <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pl-[2px] pr-2 pt-[2px]">
          <FormRow>
            {field("studentName", "Student Name", { required: true, placeholder: "e.g. Ahmed Raza" })}
            {field("phone", "Phone", { required: true, type: "tel", placeholder: "e.g. 0300-1234567" })}
            {select("source", "Source", LEAD_SOURCES.map((s) => [s, LEAD_SOURCE_LABELS[s]]), "Where did they hear about us?", true)}
            {field("enquiredOn", "Enquiry Date", { required: true, type: "date", max: today })}
            {field("contactName", "Contact Person", { placeholder: "e.g. the parent's name" })}
            {select("contactRelationship", "Relationship to Student", relationships.map((r) => [r, r]), "Select…")}
            {field("email", "Email", { type: "email" })}
            {select("programme", "Programme of Interest", programmes.map((p) => [p.key, shortProgramme(p.label)]), "Not decided")}
            {!lead ? field("nextFollowUpOn", "Next Follow-up", { type: "date", min: today }) : null}
            {!lead && user.manages
              ? select("ownerId", "Owner", team.filter((t) => t.assignable).map((t) => [t.id, t.id === user.id ? `${t.name} (you)` : t.name]))
              : null}
          </FormRow>
          <FormGroup>
            <FormLabel htmlFor="lead-notes">Notes</FormLabel>
            <Textarea id="lead-notes" name="notes" value={form.notes} onChange={onChange} disabled={saving} maxLength={2000} />
            <FieldError>{errors.notes}</FieldError>
          </FormGroup>
          {!lead && !user.manages ? <FieldHint className="-mt-2 mb-2">You'll own this lead. Other members can see it but not change it.</FieldHint> : null}
        </div>
        <ModalActions className="shrink-0">
          <ClassicButton variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </ClassicButton>
          <ClassicButton type="submit" disabled={saving}>
            {saving ? "Saving…" : lead ? "Save Changes" : "Add Lead"}
          </ClassicButton>
        </ModalActions>
      </form>
    </ClassicModal>
  );
}
