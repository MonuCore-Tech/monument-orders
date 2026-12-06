import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { formatCents } from "../../shared/money";
import { STATUSES } from "../../shared/statuses";
import { api, useApi, type OrderListItem } from "../api";
import { BottomBar, ErrorBox, Loading, PageTitle, StatusSelect } from "../components/ui";
import { formatDate } from "../format";
import { useMe } from "../session";

function Row({ o, onError }: { o: OrderListItem; onError: (m: string) => void }) {
  const [status, setStatus] = useState(o.status);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function change(next: string) {
    const prev = status;
    setStatus(next);
    setSaving(true);
    setSaved(false);
    try {
      await api(`/orders/${o.id}`, { method: "PATCH", body: { status: next } });
      setSaved(true);
    } catch (e) {
      setStatus(prev);
      onError(`${o.number}: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="order-row">
      <Link to={`/orders/${o.id}`} className="order-row-main">
        <strong>{o.number}</strong>
        <span>{o.customer_name}</span>
        <span className="muted small">
          {o.product_type}
          {o.deceased_name ? ` · ${o.deceased_name}` : ""} · {formatDate(o.order_date)}
        </span>
      </Link>
      <div className="order-row-side">
        {o.deleted_at ? (
          <span className="muted">Deleted</span>
        ) : (
          <StatusSelect value={status} onChange={(v) => void change(v)} label={`Status of order ${o.number}`} disabled={saving} />
        )}
        <span className="small" aria-live="polite">
          {saving ? "Saving…" : saved ? "Saved" : ""}
        </span>
        <span className={o.balance_cents > 0 ? "owed" : "muted small"}>
          {o.balance_cents > 0 ? `${formatCents(o.balance_cents)} due` : o.balance_cents < 0 ? `${formatCents(-o.balance_cents)} credit` : "Paid in full"}
        </span>
      </div>
    </li>
  );
}

export default function Orders() {
  const me = useMe();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const status = params.get("status") ?? "open";
  const showDeleted = params.get("deleted") === "1";
  const [typed, setTyped] = useState(q);
  const [rowError, setRowError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      if (typed !== q) {
        const next = new URLSearchParams(params);
        if (typed) next.set("q", typed);
        else next.delete("q");
        setParams(next, { replace: true });
      }
    }, 300);
    return () => clearTimeout(t);
  }, [typed, q, params, setParams]);

  const qs = new URLSearchParams();
  if (status !== "all") qs.set("status", status);
  if (q) qs.set("q", q);
  if (showDeleted) qs.set("deleted", "1");
  const { data, error, loading } = useApi<OrderListItem[]>(`/orders?${qs}`);

  function setParam(key: string, value: string | null) {
    const next = new URLSearchParams(params);
    if (value === null) next.delete(key);
    else next.set(key, value);
    setParams(next);
  }

  return (
    <>
      <PageTitle
        actions={
          <Link to="/orders/new" className="button primary hide-phone">
            New order
          </Link>
        }
      >
        Orders
      </PageTitle>
      <div className="filters">
        <input
          type="search"
          aria-label="Search orders"
          placeholder="Order number or customer name"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
        <select aria-label="Show orders with status" value={status} onChange={(e) => setParam("status", e.target.value)}>
          <option value="open">All open orders</option>
          <option value="all">Every order</option>
          {STATUSES.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
        {me.role === "owner" && (
          <label className="check">
            <input type="checkbox" checked={showDeleted} onChange={(e) => setParam("deleted", e.target.checked ? "1" : null)} />
            Show deleted
          </label>
        )}
      </div>
      <ErrorBox message={error ?? rowError} />
      {loading && !data && <Loading />}
      {data && data.length === 0 && <p className="muted">No orders match.</p>}
      {data && data.length > 0 && (
        <ul className="plain-list order-list">
          {data.map((o) => (
            <Row key={`${o.id}-${o.status}`} o={o} onError={setRowError} />
          ))}
        </ul>
      )}
      <BottomBar>
        <Link to="/orders/new" className="button primary">
          New order
        </Link>
      </BottomBar>
    </>
  );
}
