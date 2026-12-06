import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useApi, type CustomerListItem } from "../api";
import { BottomBar, ErrorBox, Loading, PageTitle } from "../components/ui";
import { useMe } from "../session";

export default function Customers() {
  const me = useMe();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const showDeleted = params.get("deleted") === "1";
  const [typed, setTyped] = useState(q);

  // Search as you type, after a short pause.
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
  if (q) qs.set("q", q);
  if (showDeleted) qs.set("deleted", "1");
  const { data, error, loading } = useApi<CustomerListItem[]>(`/customers?${qs}`);

  return (
    <>
      <PageTitle
        actions={
          <Link to="/customers/new" className="button primary hide-phone">
            Add customer
          </Link>
        }
      >
        Customers
      </PageTitle>
      <div className="filters">
        <input
          type="search"
          aria-label="Search customers"
          placeholder="Search by name or phone"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
        {me.role === "owner" && (
          <label className="check">
            <input
              type="checkbox"
              checked={showDeleted}
              onChange={(e) => {
                const next = new URLSearchParams(params);
                if (e.target.checked) next.set("deleted", "1");
                else next.delete("deleted");
                setParams(next);
              }}
            />
            Show deleted
          </label>
        )}
      </div>
      <ErrorBox message={error} />
      {loading && !data && <Loading />}
      {data && data.length === 0 && <p className="muted">{q ? "No customers match that search." : "No customers yet."}</p>}
      {data && data.length > 0 && (
        <ul className="plain-list cards">
          {data.map((c) => (
            <li key={c.id}>
              <Link to={`/customers/${c.id}`} className="row-link">
                <span>
                  <strong>{c.name}</strong>
                  {c.deceased_names && <span className="muted small"> · for {c.deceased_names}</span>}
                  <br />
                  <span className="muted small">{[c.phone, c.email].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="muted small">
                  {c.order_count} order{c.order_count === 1 ? "" : "s"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <BottomBar>
        <Link to="/customers/new" className="button primary">
          Add customer
        </Link>
      </BottomBar>
    </>
  );
}
