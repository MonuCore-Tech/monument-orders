import { useState } from "react";
import { Link, useParams } from "react-router";
import { formatCents } from "../../shared/money";
import { api, useApi, type CustomerPageData } from "../api";
import { BottomBar, ErrorBox, Loading, PageTitle, StatusBadge, useAction } from "../components/ui";
import { formatDate } from "../format";
import { useMe } from "../session";
import CustomerForm from "./CustomerForm";

export default function CustomerPage() {
  const { id } = useParams();
  const me = useMe();
  const { data, error, reload } = useApi<CustomerPageData>(`/customers/${id}`);
  const [editing, setEditing] = useState(false);
  const action = useAction();

  if (error && !data) return <ErrorBox message={error} />;
  if (!data) return <Loading />;
  const { customer, deceased, orders } = data;

  if (editing) {
    return (
      <>
        <PageTitle>Edit {customer.name}</PageTitle>
        <CustomerForm
          existing={customer}
          deceased={deceased}
          onSaved={() => {
            setEditing(false);
            reload();
          }}
          onCancel={() => setEditing(false)}
        />
      </>
    );
  }

  return (
    <>
      <PageTitle
        actions={
          <>
            {!customer.deleted_at && <button onClick={() => setEditing(true)}>Edit</button>}
            {me.role === "owner" &&
              (customer.deleted_at ? (
                <button onClick={() => action.run(async () => (await api(`/customers/${customer.id}/restore`, { method: "POST" }), reload()))}>
                  Restore customer
                </button>
              ) : (
                <button
                  className="danger"
                  onClick={() => {
                    if (confirm(`Delete ${customer.name}? You can restore them later.`)) {
                      void action.run(async () => (await api(`/customers/${customer.id}`, { method: "DELETE" }), reload()));
                    }
                  }}
                >
                  Delete
                </button>
              ))}
          </>
        }
      >
        {customer.name}
      </PageTitle>
      {customer.deleted_at && <p className="notice">This customer is deleted. Only the owner can see them.</p>}
      <ErrorBox message={action.error} />

      <div className="two-col">
        <section className="panel">
          <h2>Contact</h2>
          <dl className="details">
            <dt>Phone</dt>
            <dd>{customer.phone ? <a href={`tel:${customer.phone}`}>{customer.phone}</a> : "—"}</dd>
            <dt>Email</dt>
            <dd>{customer.email ? <a href={`mailto:${customer.email}`}>{customer.email}</a> : "—"}</dd>
            <dt>Address</dt>
            <dd>{customer.address || "—"}</dd>
            {customer.notes && (
              <>
                <dt>Notes</dt>
                <dd className="pre">{customer.notes}</dd>
              </>
            )}
          </dl>
        </section>
        <section className="panel">
          <h2>In memory of</h2>
          {deceased.length === 0 && <p className="muted">Nobody listed.</p>}
          {deceased.map((d) => (
            <div key={d.id} className="person-view">
              <strong>{d.name}</strong>
              {(d.birth_date || d.death_date) && (
                <span className="muted">
                  {" "}
                  {formatDate(d.birth_date) || "?"} – {formatDate(d.death_date) || "?"}
                </span>
              )}
              {(d.cemetery_name || d.cemetery_city || d.cemetery_section_lot) && (
                <div className="small">
                  {[d.cemetery_name, d.cemetery_city].filter(Boolean).join(", ")}
                  {d.cemetery_section_lot && ` · Section/lot ${d.cemetery_section_lot}`}
                </div>
              )}
            </div>
          ))}
        </section>
      </div>

      <section className="panel">
        <h2>Orders</h2>
        {orders.length === 0 && <p className="muted">No orders yet.</p>}
        <ul className="plain-list">
          {orders.map((o) => (
            <li key={o.id}>
              <Link to={`/orders/${o.id}`} className="row-link">
                <span>
                  <strong>{o.number}</strong> {o.product_type}
                  {o.deceased_name && <span className="muted"> · {o.deceased_name}</span>}
                  <br />
                  <span className="muted small">{formatDate(o.order_date)}</span>
                </span>
                <span className="right">
                  <StatusBadge status={o.status} />
                  <br />
                  <span className={o.balance_cents > 0 ? "owed" : "muted small"}>
                    {o.balance_cents > 0 ? `${formatCents(o.balance_cents)} due` : "Paid in full"}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {!customer.deleted_at && (
        <BottomBar>
          <Link to={`/orders/new?customer=${customer.id}`} className="button primary">
            New order for {customer.name}
          </Link>
        </BottomBar>
      )}
      {!customer.deleted_at && (
        <p className="hide-phone">
          <Link to={`/orders/new?customer=${customer.id}`} className="button primary">
            New order for {customer.name}
          </Link>
        </p>
      )}
    </>
  );
}
