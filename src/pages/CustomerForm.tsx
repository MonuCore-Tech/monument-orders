import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { api, type Customer, type Deceased } from "../api";
import { ErrorBox, Field, PageTitle, useAction } from "../components/ui";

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
    const body = {
      name: f.get("name"),
      phone: f.get("phone"),
      email: f.get("email"),
      address: f.get("address"),
      notes: f.get("notes"),
      deceased: people
        .filter((p) => p.name.trim() || p.id)
        .map((p) => ({
          id: p.id,
          name: p.name,
          birth_date: p.birth_date || null,
          death_date: p.death_date || null,
          cemetery_name: p.cemetery_name || null,
          cemetery_city: p.cemetery_city || null,
          cemetery_section_lot: p.cemetery_section_lot || null,
        })),
    };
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
            <button type="button" className="link-button" onClick={() => setPeople((l) => l.filter((x) => x.key !== p.key))}>
              Remove this person
            </button>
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
