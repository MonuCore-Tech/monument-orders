import { useState, type FormEvent } from "react";
import { enableUpdatesUrl } from "../../shared/githubRepo";
import updateWorkflow from "../../.github/workflows/auto-update.yml?raw";
import { api } from "../api";
import { ErrorBox, Field, useAction } from "./ui";

export type UpdatesSetup = { state: "hidden" | "needs-address" | "needs-file"; shopRepo: string | null };

/**
 * Owner-only card on the dashboard. The Deploy button copies the app to GitHub
 * without its daily update file, so the shop adds it once: tell us where the
 * copy lives, then press one button that opens GitHub with the file filled in.
 */
export default function TurnOnUpdates({ setup, onChange }: { setup: UpdatesSetup; onChange: () => void }) {
  const [editing, setEditing] = useState(false);
  const [address, setAddress] = useState("");
  const { busy, error, run } = useAction();

  if (setup.state === "hidden") return null;
  const askAddress = setup.state === "needs-address" || editing;

  function save(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      await api("/version/shop-repo", { method: "PUT", body: { address } });
      setEditing(false);
      onChange();
    });
  }
  function done() {
    void run(async () => {
      await api("/version/updates-setup-done", { method: "POST" });
      onChange();
    });
  }

  return (
    <div className="notice update-notice" role="status">
      <strong>Turn on automatic updates.</strong> A one-time job, about a minute. After that, new versions of the app install
      by themselves.
      {askAddress ? (
        <form className="stack" onSubmit={save}>
          <p>
            First, the address of your copy of the app on GitHub. Log in at github.com and open the repository the Deploy button
            made (it's usually called <strong>monument-orders</strong>). Copy the address from the top of your browser.
          </p>
          <Field label="Your GitHub copy's address" hint="Looks like github.com/your-name/monument-orders">
            <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="github.com/your-name/monument-orders" required />
          </Field>
          <ErrorBox message={error} />
          <div>
            <button className="primary" disabled={busy}>
              Save
            </button>{" "}
            <button type="button" className="link-button" onClick={done} disabled={busy}>
              Don't show this again
            </button>
          </div>
        </form>
      ) : (
        <div className="stack">
          <p>
            Press the button below. GitHub opens with the update file already filled in. Press the green{" "}
            <strong>Commit changes…</strong> button, then <strong>Commit changes</strong> once more. That's it. This note goes away
            within a few minutes.
          </p>
          <ErrorBox message={error} />
          <div>
            <a className="button primary" href={enableUpdatesUrl(setup.shopRepo ?? "", updateWorkflow)} target="_blank" rel="noreferrer">
              Turn on automatic updates
            </a>{" "}
            <button type="button" className="link-button" onClick={done} disabled={busy}>
              I've done this
            </button>{" "}
            <button type="button" className="link-button" onClick={() => setEditing(true)} disabled={busy}>
              Change the address ({setup.shopRepo})
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
