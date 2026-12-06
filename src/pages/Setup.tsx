import { useState, type FormEvent } from "react";
import { api } from "../api";
import { ErrorBox, Field, useAction } from "../components/ui";

function browserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Chicago";
  } catch {
    return "America/Chicago";
  }
}

const COMMON_ZONES = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Phoenix",
  "America/Los_Angeles",
  "America/Anchorage",
  "Pacific/Honolulu",
  "America/Halifax",
  "America/Toronto",
  "America/Winnipeg",
  "America/Edmonton",
  "America/Vancouver",
  "Europe/London",
  "Australia/Sydney",
];

export default function Setup({ onDone }: { onDone: () => Promise<void> }) {
  const [tz] = useState(browserTimezone);
  const zones = COMMON_ZONES.includes(tz) ? COMMON_ZONES : [tz, ...COMMON_ZONES];
  const { busy, error, run } = useAction();

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void run(async () => {
      await api("/setup", {
        body: {
          setupCode: f.get("setupCode"),
          shopName: f.get("shopName"),
          timezone: f.get("timezone"),
          name: f.get("name"),
          email: f.get("email"),
          password: f.get("password"),
        },
      });
      await onDone();
    });
  }

  return (
    <div className="narrow">
      <h1>Set up your shop</h1>
      <p>This page shows only once. You'll become the shop's Owner.</p>
      <form onSubmit={submit} className="stack">
        <Field label="Setup code" hint="The code you chose when you put the app online, or the one npm start printed.">
          <input name="setupCode" required autoComplete="off" />
        </Field>
        <Field label="Shop name">
          <input name="shopName" required maxLength={120} placeholder="Example: Hillside Memorials" />
        </Field>
        <Field label="Shop timezone" hint="Order dates and yearly order numbers use this.">
          <select name="timezone" defaultValue={tz}>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Your name">
          <input name="name" required maxLength={120} autoComplete="name" />
        </Field>
        <Field label="Your email" hint="You'll log in with this.">
          <input name="email" type="email" required autoComplete="email" />
        </Field>
        <Field label="Password" hint="At least 8 characters.">
          <input name="password" type="password" required minLength={8} autoComplete="new-password" />
        </Field>
        <ErrorBox message={error} />
        <button type="submit" className="primary" disabled={busy}>
          {busy ? "Setting up…" : "Set up my shop"}
        </button>
      </form>
    </div>
  );
}
