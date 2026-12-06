import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { api } from "../api";
import { ErrorBox, Field, useAction } from "../components/ui";

export default function ForgotPassword() {
  const { busy, error, run } = useAction();
  const [done, setDone] = useState(false);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void run(async () => {
      await api("/reset-owner", { body: { setupCode: f.get("setupCode"), email: f.get("email"), password: f.get("password") } });
      setDone(true);
    });
  }

  if (done) {
    return (
      <div className="narrow">
        <h1>Password changed</h1>
        <p>You can log in with your new password now.</p>
        <Link to="/login" className="button primary">
          Go to log in
        </Link>
      </div>
    );
  }

  return (
    <div className="narrow">
      <h1>Forgot password?</h1>
      <p>
        <strong>Staff:</strong> ask the shop owner. They can set a new password for you on the Users page.
      </p>
      <p>
        <strong>Owner:</strong> use your setup code (the one you chose when you put the app online, or the one{" "}
        <code>npm start</code> printed and saved in the <code>.dev.vars</code> file).
      </p>
      <form onSubmit={submit} className="stack">
        <Field label="Setup code">
          <input name="setupCode" required autoComplete="off" />
        </Field>
        <Field label="Owner email">
          <input name="email" type="email" required autoComplete="username" />
        </Field>
        <Field label="New password" hint="At least 8 characters.">
          <input name="password" type="password" required minLength={8} autoComplete="new-password" />
        </Field>
        <ErrorBox message={error} />
        <button type="submit" className="primary" disabled={busy}>
          Set new password
        </button>
      </form>
      <p>
        <Link to="/login">Back to log in</Link>
      </p>
    </div>
  );
}
