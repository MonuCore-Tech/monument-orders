import { Link } from "react-router";
import { formatCents } from "../../shared/money";
import { useApi, type DashboardData, type OrderCard } from "../api";
import { BottomBar, ErrorBox, Loading, PageTitle, StatusBadge } from "../components/ui";
import UpdateNotice from "../components/UpdateNotice";
import { formatDate } from "../format";
import { useMe } from "../session";

function Card({ o, showStatus }: { o: OrderCard; showStatus?: boolean }) {
  return (
    <Link to={`/orders/${o.id}`} className="order-card">
      <span className="card-top">
        <strong>{o.number}</strong>
        {o.balanceCents > 0 && <span className="owed">{formatCents(o.balanceCents)} due</span>}
      </span>
      <span>{o.customerName}</span>
      <span className="muted small">
        {o.productType} · {formatDate(o.orderDate)}
      </span>
      {showStatus && <StatusBadge status={o.status} />}
    </Link>
  );
}

export default function Dashboard() {
  const me = useMe();
  const { data, error, loading } = useApi<DashboardData>("/dashboard");

  return (
    <>
      <PageTitle
        actions={
          <Link to="/orders/new" className="button primary hide-phone">
            New order
          </Link>
        }
      >
        Dashboard
      </PageTitle>
      {me.role === "owner" && <UpdateNotice />}
      <ErrorBox message={error} />
      {loading && !data && <Loading />}
      {data && (
        <>
          <section aria-labelledby="board-h">
            <h2 id="board-h">Open orders</h2>
            <div className="board">
              {data.byStatus.map((col) => (
                <div key={col.key} className="board-col" style={{ borderTopColor: col.color }}>
                  <h3>
                    {col.label} <span className="count">{col.orders.length}</span>
                  </h3>
                  {col.orders.length === 0 ? (
                    <p className="muted small">None</p>
                  ) : (
                    col.orders.map((o) => <Card key={o.id} o={o} />)
                  )}
                </div>
              ))}
            </div>
          </section>

          <div className="two-col">
            <section aria-labelledby="due-h" className="panel">
              <h2 id="due-h">
                Balance Due <span className="total">{formatCents(data.balanceDue.totalCents)}</span>
              </h2>
              {data.balanceDue.orders.length === 0 ? (
                <p className="muted">Nobody owes anything right now.</p>
              ) : (
                <ul className="plain-list">
                  {data.balanceDue.orders.map((o) => (
                    <li key={o.id}>
                      <Link to={`/orders/${o.id}`} className="row-link">
                        <span>
                          <strong>{o.number}</strong> {o.customerName}
                        </span>
                        <span className="owed">{formatCents(o.balanceCents)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="proof-h" className="panel">
              <h2 id="proof-h">Waiting on Proof Approval</h2>
              {data.awaitingProof.length === 0 ? (
                <p className="muted">No proofs out right now.</p>
              ) : (
                <ul className="plain-list">
                  {data.awaitingProof.map((o) => (
                    <li key={o.id}>
                      <Link to={`/orders/${o.id}`} className="row-link">
                        <span>
                          <strong>{o.number}</strong> {o.customerName}
                        </span>
                        <span className="muted small">{formatDate(o.orderDate)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
      <BottomBar>
        <Link to="/orders/new" className="button primary">
          New order
        </Link>
      </BottomBar>
    </>
  );
}
