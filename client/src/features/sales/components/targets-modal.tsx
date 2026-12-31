import { useState, type FormEvent } from "react";

import { formatMonth } from "@portal/shared/sales/dates";

import { Alert, ClassicButton, ClassicModal, FieldHint, ModalActions } from "@/components/classic/classic";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

import { salesAction, type SalesReport } from "../api";

/** The month's admissions target for each member of the sales team. */
export function TargetsModal({ month, team, onClose }: { month: string; team: SalesReport["team"]; onClose: () => void }) {
  const people = team.filter((t) => t.canHaveTarget);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(people.map((t) => [t.id, t.target === null ? "" : String(t.target)])));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const targets = people.map((t) => ({ userId: t.id, target: values[t.id].trim() === "" ? null : Number(values[t.id]) }));
    if (targets.some(({ target }) => target !== null && !(Number.isInteger(target) && target >= 0 && target <= 1000))) {
      return setError("Enter whole numbers from 0 to 1000.");
    }
    setSaving(true);
    const result = await salesAction("put", "/targets", { month, targets });
    setSaving(false);
    if (result.status !== "success") return setError(result.message);
    toast.success("Targets saved.");
    onClose();
  }

  return (
    <ClassicModal open onClose={onClose} title={`Targets for ${formatMonth(month)}`} width={440}>
      <form onSubmit={submit} noValidate>
        {error ? <Alert>{error}</Alert> : null}
        {people.length === 0 ? (
          <p className="text-sm text-mid-foreground">There are no Sales Members yet. An admin adds them on the Users page.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {people.map((t) => (
              <label key={t.id} className="flex items-center justify-between gap-3 text-sm font-medium">
                <span className="min-w-0 [overflow-wrap:anywhere]">{t.name}</span>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={1000}
                  value={values[t.id]}
                  onChange={(e) => {
                    setValues({ ...values, [t.id]: e.target.value });
                    setError("");
                  }}
                  placeholder="None"
                  className="w-[110px]"
                />
              </label>
            ))}
            <FieldHint>Students each person should get admitted this month. Leave empty for no target.</FieldHint>
          </div>
        )}
        <ModalActions>
          <ClassicButton variant="outline" onClick={onClose}>
            Cancel
          </ClassicButton>
          <ClassicButton type="submit" disabled={saving || people.length === 0}>
            Save Targets
          </ClassicButton>
        </ModalActions>
      </form>
    </ClassicModal>
  );
}
