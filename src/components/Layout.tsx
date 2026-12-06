import { NavLink, Outlet, useNavigate } from "react-router";
import { api } from "../api";
import { useSession } from "../session";

export default function Layout() {
  const { me } = useSession();
  const navigate = useNavigate();
  const owner = me.role === "owner";

  async function logout() {
    await api("/logout", { method: "POST" }).catch(() => undefined);
    window.dispatchEvent(new Event("mo:logged-out"));
    navigate("/login");
  }

  return (
    <div className="app">
      <header className="topbar">
        <NavLink to="/" className="shop-name">
          {me.shop.name || "Monument Orders"}
        </NavLink>
        <nav className="mainnav" aria-label="Main">
          <NavLink to="/" end>
            Dashboard
          </NavLink>
          <NavLink to="/orders">Orders</NavLink>
          <NavLink to="/customers">Customers</NavLink>
          {owner && <NavLink to="/users">Users</NavLink>}
          {owner && <NavLink to="/backup">Backup</NavLink>}
        </nav>
        <div className="who">
          <span className="who-name">
            {me.name}
            {owner ? " (Owner)" : ""}
          </span>
          <button type="button" className="link-button" onClick={logout}>
            Log out
          </button>
        </div>
      </header>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
