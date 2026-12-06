import { useState, type FormEvent } from "react";
import { api, useApi, type User } from "../api";
import { ErrorBox, Field, Loading, PageTitle, useAction } from "../components/ui";
import { useMe } from "../session";

export function OwnerOnly() {
  return (
    <>
      <PageTitle>Owner only</PageTitle>
      <p className="notice">Only the owner can manage users.</p>
    </>
  );
}

function UserRow({ u, isMe, onChanged }: { u: User; isMe: boolean; onChanged: () => void }) {
  const [resetting, setResetting] = useState(false);
  const { busy, error, run } = useAction();

  function resetPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void run(async () => {
      await api(`/users/${u.id}`, { method: "PATCH", body: { password: f.get("password") } });
      setResetting(false);
      alert(`New password set for ${u.name}. Tell them in person.`);
    });
  }

  return (
    <li className={u.disabled ? "user-row disabled" : "user-row"}>
      <div className="user-main">
        <strong>{u.name}</strong> <span className="tag">{u.role === "owner" ? "Owner" : "Staff"}</span>
        {u.disabled && <span className="tag off">Turned off</span>}
        <br />
        <span className="muted small">{u.email}</span>
      </div>
      <div className="actions">
        <button onClick={() => setResetting((r) => !r)}>{isMe ? "Change my password" : "Reset password"}</button>
        {!isMe && (
          <button
            className={u.disabled ? "" : "danger"}
            disabled={busy}
            onClick={() =>
              run(async () => {
                await api(`/users/${u.id}`, { method: "PATCH", body: { disabled: !u.disabled } });
                onChanged();
              })
            }
          >
            {u.disabled ? "Turn login back on" : "Turn off login"}
          </button>
        )}
      </div>
      {resetting && (
        <form onSubmit={resetPassword} className="inline-form">
          <Field label={`New password for ${u.name}`} hint="At least 8 characters.">
            <input name="password" type="password" minLength={8} required autoComplete="new-password" />
          </Field>
          <button type="submit" className="primary" disabled={busy}>
            Save password
          </button>
        </form>
      )}
      <ErrorBox message={error} />
    </li>
  );
}

export default function Users() {
  const me = useMe();
  const owner = me.role === "owner";
  const { data, error, reload } = useApi<User[]>(owner ? "/users" : null);
  const add = useAction();

  if (!owner) return <OwnerOnly />;

  function addStaff(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    void add.run(async () => {
      await api("/users", { body: { name: f.get("name"), email: f.get("email"), password: f.get("password"), role: "staff" } });
      form.reset();
      reload();
    });
  }

  return (
    <>
      <PageTitle>Users</PageTitle>
      <p className="muted">Staff can do everything except manage users, delete things, and make backups.</p>
      <ErrorBox message={error} />
      {!data && !error && <Loading />}
      {data && (
        <ul className="plain-list">
          {data.map((u) => (
            <UserRow key={u.id} u={u} isMe={u.id === me.id} onChanged={reload} />
          ))}
        </ul>
      )}
      <form onSubmit={addStaff} className="stack form-card">
        <h2>Add staff</h2>
        <div className="grid-2">
          <Field label="Name">
            <input name="name" required maxLength={120} />
          </Field>
          <Field label="Email" hint="They log in with this.">
            <input name="email" type="email" required />
          </Field>
          <Field label="Starting password" hint="At least 8 characters. Tell them in person.">
            <input name="password" type="password" minLength={8} required autoComplete="new-password" />
          </Field>
        </div>
        <ErrorBox message={add.error} />
        <button type="submit" className="primary" disabled={add.busy}>
          Add staff
        </button>
      </form>
    </>
  );
}
