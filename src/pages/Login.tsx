import type { FormEvent } from "react";
import { Link } from "react-router";
import { api } from "../api";
import { ErrorBox, Field, useAction } from "../components/ui";

export default function Login({ onDone }: { onDone: () => Promise<void> }) {
  const { busy, error, run } = useAction();

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void run(async () => {
      await api("/login", { body: { email: f.get("email"), password: f.get("password") } });
      await onDone();
    });
  }

  return (
    <div className="narrow">
      <h1>Log in</h1>
      <form onSubmit={submit} className="stack">
        <Field label="Email">
          <input name="email" type="email" required autoComplete="username" />
        </Field>
        <Field label="Password">
          <input name="password" type="password" required autoComplete="current-password" />
        </Field>
        <ErrorBox message={error} />
        <button type="submit" className="primary" disabled={busy}>
          {busy ? "Logging in…" : "Log in"}
        </button>
      </form>
      <p>
        <Link to="/forgot">Forgot password?</Link>
      </p>
    </div>
  );
}
