import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { APPROVAL_LABELS, PAYMENT_METHOD_LABELS, PRODUCT_TYPES, type PaymentMethod } from "../../shared/labels";
import { centsToInput, formatCents, parseDollars } from "../../shared/money";
import { todayInTimezone } from "../../shared/orderNumber";
import { api, useApi, type ActivityRow, type CustomerPageData, type OrderPageData, type Person } from "../api";
import { ErrorBox, Field, Loading, PageTitle, StatusSelect, useAction } from "../components/ui";
import { formatBytes, formatDate, formatDateTime } from "../format";
import { useMe } from "../session";

const FIELD_LABELS: Record<string, string> = {
  customer_id: "Customer",
  deceased_id: "In memory of",
  salesperson_id: "Salesperson",
  order_date: "Order date",
  product_type: "Product",
  granite_color: "Granite color",
  size: "Size",
  design_notes: "Inscription and design notes",
  total_cents: "Total price",
  customer_name: "Customer name",
  customer_phone: "Customer phone",
  customer_email: "Customer email",
  customer_address: "Customer address",
  customer_notes: "Customer notes",
  deceased_name: "name",
  deceased_birth_date: "born",
  deceased_death_date: "died",
  deceased_cemetery_name: "cemetery",
  deceased_cemetery_city: "cemetery city",
  deceased_cemetery_section_lot: "section/lot",
  amount_cents: "amount",
  paid_on: "date",
  method: "method",
  is_deposit: "deposit",
};

function change(oldV: string | null, newV: string | null) {
  return `${oldV || "(blank)"} → ${newV || "(blank)"}`;
}

export function describeActivity(a: ActivityRow): string {
  const label = (a.field && FIELD_LABELS[a.field]) || a.field || "";
  switch (a.kind) {
    case "created":
      return "Order created";
    case "status":
      return `Status: ${change(a.old_value, a.new_value)}`;
    case "approval":
      return `Cemetery approval: ${change(a.old_value, a.new_value)}`;
    case "field":
      if (a.field === "deceased") {
        return a.new_value ? `Added to "In memory of": ${a.new_value}` : `Removed from "In memory of": ${a.old_value}`;
      }
      if (a.field?.startsWith("deceased_")) return `${a.note ?? "In memory of"}, ${label}: ${change(a.old_value, a.new_value)}`;
      return `${label}: ${change(a.old_value, a.new_value)}`;
    case "payment":
      return a.field ? `Payment ${label} corrected: ${change(a.old_value, a.new_value)}` : `Payment recorded: ${a.new_value}`;
    case "payment_void":
      return `Payment voided: ${a.old_value}`;
    case "attachment":
      if (a.field === "deleted") return `File removed: ${a.old_value}`;
      if (a.field === "restored") return `File restored: ${a.new_value}`;
      return `File added: ${a.new_value}`;
    case "note":
      return a.note ?? "";
    case "deleted":
      return "Order deleted";
    case "restored":
      return "Order restored";
    default:
      return a.kind;
  }
}

function DetailsEditor({ data, onSaved, onCancel }: { data: OrderPageData; onSaved: () => void; onCancel: () => void }) {
  const { order } = data;
  const { data: cust } = useApi<CustomerPageData>(`/customers/${order.customer_id}`);
  const { data: people } = useApi<Person[]>("/people");
  const { busy, error, setError, run } = useAction();

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const total = parseDollars(String(f.get("total") ?? ""));
    if (total === null) return setError("Total price should be a dollar amount, like 2,450.00");
    const next: Record<string, unknown> = {
      deceased_id: f.get("deceased_id") || null,
      order_date: f.get("order_date"),
      salesperson_id: f.get("salesperson_id") || null,
      product_type: f.get("product_type"),
      granite_color: String(f.get("granite_color") ?? "").trim() || null,
      size: String(f.get("size") ?? "").trim() || null,
      design_notes: String(f.get("design_notes") ?? "").trim() || null,
      total_cents: total,
    };
    // Send only what changed, so someone else's edit made meanwhile isn't undone.
    const body = Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== (order[k as keyof typeof order] ?? null)));
    void run(async () => {
      if (Object.keys(body).length) await api(`/orders/${order.id}`, { method: "PATCH", body });
      onSaved();
    });
  }

  const deceasedList = cust?.deceased ?? (data.deceased ? [data.deceased] : []);
  const peopleList = people ?? (data.salesperson ? [data.salesperson] : []);
  const productTypes: string[] = PRODUCT_TYPES.includes(order.product_type as (typeof PRODUCT_TYPES)[number])
    ? [...PRODUCT_TYPES]
    : [order.product_type, ...PRODUCT_TYPES];

  return (
    <form onSubmit={submit} className="stack">
      <div className="grid-2">
        <Field label="In memory of">
          <select name="deceased_id" defaultValue={order.deceased_id ?? ""} key={deceasedList.length}>
            <option value="">Not set</option>
            {deceasedList.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Order date">
          <input name="order_date" type="date" required defaultValue={order.order_date} />
        </Field>
        <Field label="Product">
          <select name="product_type" defaultValue={order.product_type}>
            {productTypes.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </Field>
        <Field label="Salesperson">
          <select name="salesperson_id" defaultValue={order.salesperson_id ?? ""} key={peopleList.length}>
            <option value="">Not set</option>
            {peopleList.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Granite color">
          <input name="granite_color" maxLength={200} defaultValue={order.granite_color ?? ""} />
        </Field>
        <Field label="Size">
          <input name="size" maxLength={200} defaultValue={order.size ?? ""} />
        </Field>
        <Field label="Total price">
          <input name="total" inputMode="decimal" defaultValue={centsToInput(order.total_cents)} />
        </Field>
      </div>
      <Field label="Inscription and design notes">
        <textarea name="design_notes" rows={5} maxLength={10000} defaultValue={order.design_notes ?? ""} />
      </Field>
      <ErrorBox message={error} />
      <div className="actions">
        <button type="submit" className="primary" disabled={busy}>
          Save changes
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function AddPayment({ orderId, isFirst, tz, onSaved }: { orderId: string; isFirst: boolean; tz: string; onSaved: () => void }) {
  const { busy, error, setError, run } = useAction();
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const amount = parseDollars(String(f.get("amount") ?? ""));
    if (!amount) return setError("Enter the amount paid, like 1,000.00");
    void run(async () => {
      await api(`/orders/${orderId}/payments`, {
        body: { paid_on: f.get("paid_on"), amount_cents: amount, method: f.get("method"), is_deposit: f.get("is_deposit") === "on" },
      });
      form.reset();
      onSaved();
    });
  }
  return (
    <form onSubmit={submit} className="stack add-payment" key={String(isFirst)}>
      <h3>Record a payment</h3>
      <div className="grid-2">
        <Field label="Amount">
          <input name="amount" inputMode="decimal" placeholder="$0.00" required />
        </Field>
        <Field label="Date paid">
          <input name="paid_on" type="date" required defaultValue={todayInTimezone(new Date(), tz)} />
        </Field>
        <Field label="Paid by">
          <select name="method" defaultValue="check">
            {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <label className="check big">
          <input name="is_deposit" type="checkbox" defaultChecked={isFirst} />
          This is the deposit
        </label>
      </div>
      <ErrorBox message={error} />
      <button type="submit" className="primary" disabled={busy}>
        Record payment
      </button>
    </form>
  );
}

export default function OrderPage() {
  const { id } = useParams();
  const me = useMe();
  const tz = me.shop.timezone;
  const { data, error, reload } = useApi<OrderPageData>(`/orders/${id}`);
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState("");
  const action = useAction();
  const upload = useAction();

  if (error && !data) return <ErrorBox message={error} />;
  if (!data) return <Loading />;
  const { order, customer, deceased, salesperson, payments, attachments, activity } = data;
  const deleted = !!order.deleted_at;
  const owner = me.role === "owner";

  const patch = (body: Record<string, unknown>) =>
    action.run(async () => {
      await api(`/orders/${order.id}`, { method: "PATCH", body });
      reload();
    });

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    await upload.run(async () => {
      for (const file of Array.from(files)) {
        if (file.size > 20 * 1024 * 1024) throw new Error(`${file.name}: File is over 20 MB`);
        const fd = new FormData();
        fd.append("file", file);
        await api(`/orders/${order.id}/attachments`, { body: fd });
      }
    });
    reload();
  }

  return (
    <>
      <PageTitle
        actions={
          owner &&
          (deleted ? (
            <button onClick={() => action.run(async () => (await api(`/orders/${order.id}/restore`, { method: "POST" }), reload()))}>
              Restore order
            </button>
          ) : (
            <button
              className="danger"
              onClick={() => {
                if (confirm(`Delete order ${order.number}? You can restore it later.`)) {
                  void action.run(async () => (await api(`/orders/${order.id}`, { method: "DELETE" }), reload()));
                }
              }}
            >
              Delete order
            </button>
          ))
        }
      >
        Order {order.number}
      </PageTitle>
      {deleted && <p className="notice">This order is deleted. Only the owner can see it.</p>}
      <p className="subtitle">
        <Link to={`/customers/${customer.id}`}>{customer.name}</Link>
        {customer.phone && (
          <>
            {" · "}
            <a href={`tel:${customer.phone}`}>{customer.phone}</a>
          </>
        )}
        {deceased && <> · In memory of {deceased.name}</>}
      </p>
      <ErrorBox message={action.error} />

      <div className="order-top">
        <section className="panel">
          <div className="grid-2 tight">
            <Field label="Status">
              <StatusSelect id="order-status" label="Status" value={order.status} disabled={deleted || action.busy} onChange={(v) => void patch({ status: v })} />
            </Field>
            <Field label="Cemetery approval">
              <select
                value={order.cemetery_approval}
                disabled={deleted || action.busy}
                onChange={(e) => void patch({ cemetery_approval: e.target.value })}
              >
                {Object.entries(APPROVAL_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {deceased && (deceased.cemetery_name || deceased.cemetery_section_lot) && (
            <p className="small">
              Cemetery: {[deceased.cemetery_name, deceased.cemetery_city].filter(Boolean).join(", ")}
              {deceased.cemetery_section_lot && ` · Section/lot ${deceased.cemetery_section_lot}`}
            </p>
          )}
        </section>

        <section className="panel money" aria-label="Money">
          <div>
            <span className="muted">Total</span>
            <strong>{formatCents(order.total_cents)}</strong>
          </div>
          <div>
            <span className="muted">Paid</span>
            <strong>{formatCents(data.paid_cents)}</strong>
          </div>
          <div className={data.balance_cents > 0 ? "balance due" : "balance paid"}>
            <span>Balance Due</span>
            <strong data-testid="balance">{formatCents(Math.max(0, data.balance_cents))}</strong>
            {data.balance_cents === 0 && order.total_cents > 0 && <span className="paid-in-full">Paid in full</span>}
            {data.balance_cents < 0 && <span className="paid-in-full">Paid in full, {formatCents(-data.balance_cents)} credit</span>}
          </div>
        </section>
      </div>

      <section className="panel">
        <div className="panel-head">
          <h2>Details</h2>
          {!editing && !deleted && <button onClick={() => setEditing(true)}>Edit details</button>}
        </div>
        {editing ? (
          <DetailsEditor
            data={data}
            onSaved={() => {
              setEditing(false);
              reload();
            }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <dl className="details">
            <dt>Product</dt>
            <dd>{order.product_type}</dd>
            <dt>Granite color</dt>
            <dd>{order.granite_color || "—"}</dd>
            <dt>Size</dt>
            <dd>{order.size || "—"}</dd>
            <dt>Order date</dt>
            <dd>{formatDate(order.order_date)}</dd>
            <dt>Salesperson</dt>
            <dd>{salesperson?.name || "—"}</dd>
            <dt>Inscription and design notes</dt>
            <dd className="pre">{order.design_notes || "—"}</dd>
          </dl>
        )}
      </section>

      <section className="panel">
        <h2>Payments</h2>
        {payments.length === 0 && <p className="muted">No payments yet.</p>}
        <ul className="plain-list">
          {payments.map((p) => (
            <li key={p.id} className={p.voided_at ? "payment voided" : "payment"}>
              <span>
                <strong>{formatCents(p.amount_cents)}</strong> {PAYMENT_METHOD_LABELS[p.method as PaymentMethod] ?? p.method}
                {p.is_deposit && <span className="tag">Deposit</span>}
                <br />
                <span className="muted small">
                  {formatDate(p.paid_on)}
                  {p.voided_at && ` · voided ${formatDateTime(p.voided_at, tz)}`}
                </span>
              </span>
              {!p.voided_at && !deleted && (
                <button
                  className="small-button"
                  onClick={() => {
                    if (confirm(`Void the ${formatCents(p.amount_cents)} payment? It stays on the list, crossed out.`)) {
                      void action.run(async () => (await api(`/payments/${p.id}/void`, { method: "POST" }), reload()));
                    }
                  }}
                >
                  Void
                </button>
              )}
            </li>
          ))}
        </ul>
        {!deleted && <AddPayment orderId={order.id} isFirst={payments.filter((p) => !p.voided_at).length === 0} tz={tz} onSaved={reload} />}
      </section>

      <section className="panel">
        <h2>Proofs, photos and forms</h2>
        {attachments.length === 0 && <p className="muted">No files yet.</p>}
        <div className="files">
          {attachments.map((a) => (
            <figure key={a.id} className={a.deleted_at ? "file deleted" : "file"}>
              <a href={`/api/attachments/${a.id}`} target="_blank" rel="noreferrer">
                {a.content_type.startsWith("image/") && !a.deleted_at ? (
                  <img src={`/api/attachments/${a.id}`} alt={a.filename} loading="lazy" />
                ) : (
                  <span className="file-icon">{a.content_type === "application/pdf" ? "PDF" : "File"}</span>
                )}
              </a>
              <figcaption>
                <span className="filename">{a.filename}</span>
                <span className="muted small">{formatBytes(a.size_bytes)}</span>
                {owner &&
                  (a.deleted_at ? (
                    <button className="link-button" onClick={() => action.run(async () => (await api(`/attachments/${a.id}/restore`, { method: "POST" }), reload()))}>
                      Restore
                    </button>
                  ) : (
                    <button
                      className="link-button"
                      onClick={() => {
                        if (confirm(`Remove ${a.filename}? You can restore it later.`)) {
                          void action.run(async () => (await api(`/attachments/${a.id}`, { method: "DELETE" }), reload()));
                        }
                      }}
                    >
                      Remove
                    </button>
                  ))}
              </figcaption>
            </figure>
          ))}
        </div>
        {!deleted && (
          <label className="button upload">
            {upload.busy ? "Uploading…" : "Add pictures or PDFs"}
            <input
              type="file"
              accept="image/*,application/pdf"
              multiple
              hidden
              disabled={upload.busy}
              onChange={(e) => {
                void onFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        )}
        <span className="hint"> Up to 20 MB each.</span>
        <ErrorBox message={upload.error} />
      </section>

      <section className="panel">
        <h2>Activity</h2>
        {!deleted && (
          <form
            className="note-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!note.trim()) return;
              void action.run(async () => {
                await api(`/orders/${order.id}/notes`, { body: { note } });
                setNote("");
                reload();
              });
            }}
          >
            <textarea aria-label="Add a note" placeholder="Add a note (phone call, change request, …)" value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
            <button type="submit" disabled={!note.trim() || action.busy}>
              Add note
            </button>
          </form>
        )}
        <ol className="activity">
          {activity.map((a) => (
            <li key={a.id} className={`act act-${a.kind}`}>
              <span className="act-what">{describeActivity(a)}</span>
              <span className="muted small">
                {formatDateTime(a.at, tz)}
                {a.user_name && ` · ${a.user_name}`}
              </span>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
