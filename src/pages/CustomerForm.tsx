import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { api, type Customer, type Deceased } from "../api";
import { ErrorBox, Field, PageTitle, useAction } from "../components/ui";
import { useMe } from "../session";

type DeceasedDraft = Partial<Deceased> & { key: number; name: string };

let nextKey = 1;
function blankDeceased(): DeceasedDraft {
  return { key: nextKey++, name: "" };
}

/** Add a new customer, or edit one (when `existing` is given). */
export default function CustomerForm({
  existing,
  deceased: existingDeceased,
  onSaved,
  onCancel,
}: {
  existing?: Customer;
  deceased?: Deceased[];
  onSaved?: () => void;
  onCancel?: () => void;
}) {
  const navigate = useNavigate();
  const me = useMe();
  const { busy, error, run } = useAction();
  const [people, setPeople] = useState<DeceasedDraft[]>(() =>
    existingDeceased?.length ? existingDeceased.map((d) => ({ ...d, key: nextKey++ })) : existing ? [] : [blankDeceased()],
  );

  function updatePerson(key: number, field: keyof Deceased, value: string) {
    setPeople((list) => list.map((p) => (p.key === key ? { ...p, [field]: value } : p)));
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const fields = ["name", "phone", "email", "address", "notes"] as const;
    const cols = ["name", "birth_date", "death_date", "cemetery_name", "cemetery_city", "cemetery_section_lot"] as const;
    const clean = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
    // When editing, send only what changed, so two people editing at once
    // don't undo each other's work.
    const body: Record<string, unknown> = {};
    for (const k of fields) {
      const v = clean(f.get(k));
      if (!existing || v !== (existing[k] ?? null)) body[k] = v ?? "";
    }
    const deceased: Record<string, unknown>[] = [];
    for (const p of people) {
      if (!p.id) {
        if (p.name.trim()) deceased.push(Object.fromEntries(cols.map((c) => [c, clean(p[c])])));
        continue;
      }
      const orig = existingDeceased?.find((d) => d.id === p.id);
      const changed: Record<string, unknown> = {};
      for (const c of cols) if (clean(p[c]) !== (orig?.[c] ?? null)) changed[c] = clean(p[c]);
      if (Object.keys(changed).length) deceased.push({ id: p.id, ...changed });
    }
    if (deceased.length) body.deceased = deceased;
    const removed = (existingDeceased ?? []).filter((d) => !people.some((p) => p.id === d.id)).map((d) => d.id);
    if (removed.length) body.remove_deceased = removed;
    void run(async () => {
      if (existing) {
        await api(`/customers/${existing.id}`, { method: "PATCH", body });
        onSaved?.();
      } else {
        const { id } = await api<{ id: string }>("/customers", { body });
        navigate(`/customers/${id}`);
      }
    });
  }

  return (
    <>
      {!existing && <PageTitle>Add customer</PageTitle>}
      <form onSubmit={submit} className="stack form-card">
        <h2>Customer</h2>
        <div className="grid-2">
          <Field label="Name">
            <input name="name" required maxLength={200} defaultValue={existing?.name ?? ""} />
          </Field>
          <Field label="Phone">
            <input name="phone" type="tel" maxLength={50} defaultValue={existing?.phone ?? ""} />
          </Field>
          <Field label="Email">
            <input name="email" type="email" maxLength={254} defaultValue={existing?.email ?? ""} />
          </Field>
          <Field label="Mailing address">
            <input name="address" maxLength={500} defaultValue={existing?.address ?? ""} />
          </Field>
        </div>
        <Field label="Notes">
          <textarea name="notes" rows={2} maxLength={5000} defaultValue={existing?.notes ?? ""} />
        </Field>

        <h2>In memory of</h2>
        {people.length === 0 && <p className="muted">Nobody listed yet.</p>}
        {people.map((p, i) => (
          <fieldset key={p.key} className="person">
            <legend>Person {i + 1}</legend>
            <div className="grid-2">
              <Field label="Name">
                <input value={p.name} maxLength={200} onChange={(e) => updatePerson(p.key, "name", e.target.value)} />
              </Field>
              <div className="grid-2 tight">
                <Field label="Born">
                  <input type="date" value={p.birth_date ?? ""} onChange={(e) => updatePerson(p.key, "birth_date", e.target.value)} />
                </Field>
                <Field label="Died">
                  <input type="date" value={p.death_date ?? ""} onChange={(e) => updatePerson(p.key, "death_date", e.target.value)} />
                </Field>
              </div>
              <Field label="Cemetery">
                <input value={p.cemetery_name ?? ""} maxLength={200} onChange={(e) => updatePerson(p.key, "cemetery_name", e.target.value)} />
              </Field>
              <div className="grid-2 tight">
                <Field label="Cemetery city">
                  <input value={p.cemetery_city ?? ""} maxLength={200} onChange={(e) => updatePerson(p.key, "cemetery_city", e.target.value)} />
                </Field>
                <Field label="Section / lot">
                  <input
                    value={p.cemetery_section_lot ?? ""}
                    maxLength={200}
                    onChange={(e) => updatePerson(p.key, "cemetery_section_lot", e.target.value)}
                  />
                </Field>
              </div>
            </div>
            {(!p.id || me.role === "owner") && (
              <button type="button" className="link-button" onClick={() => setPeople((l) => l.filter((x) => x.key !== p.key))}>
                Remove this person
              </button>
            )}
          </fieldset>
        ))}
        <button type="button" onClick={() => setPeople((l) => [...l, blankDeceased()])}>
          Add another person
        </button>

        <ErrorBox message={error} />
        <div className="actions">
          <button type="submit" className="primary" disabled={busy}>
            {existing ? "Save changes" : "Save customer"}
          </button>
          {onCancel && (
            <button type="button" onClick={onCancel}>
              Cancel
            </button>
          )}
        </div>
      </form>
    </>
  );
}
