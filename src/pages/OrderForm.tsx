import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { APPROVAL_LABELS, PRODUCT_TYPES } from "../../shared/labels";
import { parseDollars } from "../../shared/money";
import { todayInTimezone } from "../../shared/orderNumber";
import { api, useApi, type CustomerListItem, type CustomerPageData, type Person } from "../api";
import { ErrorBox, Field, PageTitle, useAction } from "../components/ui";
import { useMe } from "../session";

function CustomerPicker({ onPick }: { onPick: (id: string) => void }) {
  const [q, setQ] = useState("");
  const { data } = useApi<CustomerListItem[]>(q.trim().length >= 2 ? `/customers?q=${encodeURIComponent(q.trim())}` : null);
  return (
    <div className="stack">
      <Field label="Find the customer">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or phone" autoFocus />
      </Field>
      {data && data.length === 0 && <p className="muted">No match.</p>}
      {data && data.length > 0 && (
        <ul className="plain-list">
          {data.map((c) => (
            <li key={c.id}>
              <button type="button" className="row-link full" onClick={() => onPick(c.id)}>
                <span>
                  <strong>{c.name}</strong> <span className="muted small">{c.phone}</span>
                </span>
                <span className="muted small">Choose</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p>
        New customer? <Link to="/customers/new">Add them first</Link>.
      </p>
    </div>
  );
}

export default function OrderForm() {
  const me = useMe();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const customerId = params.get("customer");
  const { data: cust, error: custError } = useApi<CustomerPageData>(customerId ? `/customers/${customerId}` : null);
  const { data: people } = useApi<Person[]>("/people");
  const { busy, error, setError, run } = useAction();

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const total = parseDollars(String(f.get("total") || "0"));
    if (total === null) {
      setError("Total price should be a dollar amount, like 2,450.00");
      return;
    }
    void run(async () => {
      const { id } = await api<{ id: string }>("/orders", {
        body: {
          customer_id: customerId,
          deceased_id: f.get("deceased_id") || null,
          order_date: f.get("order_date"),
          salesperson_id: f.get("salesperson_id") || null,
          product_type: f.get("product_type"),
          granite_color: f.get("granite_color"),
          size: f.get("size"),
          design_notes: f.get("design_notes"),
          total_cents: total,
          cemetery_approval: f.get("cemetery_approval"),
        },
      });
      navigate(`/orders/${id}`);
    });
  }

  return (
    <>
      <PageTitle>New order</PageTitle>
      {!customerId && <CustomerPicker onPick={(id) => setParams({ customer: id })} />}
      <ErrorBox message={custError} />
      {cust && (
        <form onSubmit={submit} className="stack form-card">
          <p>
            Customer: <strong>{cust.customer.name}</strong>{" "}
            <button type="button" className="link-button" onClick={() => setParams({})}>
              Change
            </button>
          </p>
          <div className="grid-2">
            <Field label="In memory of">
              <select name="deceased_id" defaultValue={cust.deceased[0]?.id ?? ""}>
                <option value="">Not set</option>
                {cust.deceased.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Order date">
              <input name="order_date" type="date" required defaultValue={todayInTimezone(new Date(), me.shop.timezone)} />
            </Field>
            <Field label="Product">
              <select name="product_type" required defaultValue="Upright">
                {PRODUCT_TYPES.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </Field>
            <Field label="Salesperson">
              <select name="salesperson_id" defaultValue={me.id}>
                <option value="">Not set</option>
                {(people ?? [{ id: me.id, name: me.name }]).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Granite color">
              <input name="granite_color" maxLength={200} placeholder="Example: Jet Black" />
            </Field>
            <Field label="Size">
              <input name="size" maxLength={200} placeholder="Example: 3-0 x 0-8 x 2-0" />
            </Field>
            <Field label="Total price">
              <input name="total" inputMode="decimal" placeholder="$0.00" />
            </Field>
            <Field label="Cemetery approval">
              <select name="cemetery_approval" defaultValue="not_needed">
                {Object.entries(APPROVAL_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Inscription and design notes">
            <textarea name="design_notes" rows={4} maxLength={10000} />
          </Field>
          <ErrorBox message={error} />
          <button type="submit" className="primary" disabled={busy}>
            Save order
          </button>
        </form>
      )}
    </>
  );
}
