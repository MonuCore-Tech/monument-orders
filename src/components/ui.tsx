import { useState, type ReactNode } from "react";
import { statusColor, statusLabel, STATUSES } from "../../shared/statuses";

export function ErrorBox({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <p className="error" role="alert">
      {message}
    </p>
  );
}

export function Loading() {
  return <p className="muted">Loading…</p>;
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className="badge" style={{ background: statusColor(status) }}>
      {statusLabel(status)}
    </span>
  );
}

/** A status dropdown. Includes the order's current status even if it's no longer in the list. */
export function StatusSelect({
  value,
  onChange,
  label,
  disabled,
  id,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  disabled?: boolean;
  id?: string;
}) {
  const known = STATUSES.some((s) => s.key === value);
  return (
    <select
      id={id}
      aria-label={label}
      className="status-select"
      style={{ borderLeftColor: statusColor(value) }}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    >
      {!known && <option value={value}>{statusLabel(value)}</option>}
      {STATUSES.map((s) => (
        <option key={s.key} value={s.key}>
          {s.label}
        </option>
      ))}
    </select>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

/** Runs an async action, showing its error and a busy state. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, setError, run };
}

export function PageTitle({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-title">
      <h1>{children}</h1>
      {actions && <div className="title-actions">{actions}</div>}
    </div>
  );
}

/** Main button pinned to the bottom of the screen on phones. */
export function BottomBar({ children }: { children: ReactNode }) {
  return <div className="bottom-bar">{children}</div>;
}
