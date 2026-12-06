import { useCallback, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router";
import { api, ApiError, type Me } from "./api";
import Layout from "./components/Layout";
import Backup from "./pages/Backup";
import CustomerForm from "./pages/CustomerForm";
import CustomerPage from "./pages/CustomerPage";
import Customers from "./pages/Customers";
import Dashboard from "./pages/Dashboard";
import ForgotPassword from "./pages/ForgotPassword";
import Login from "./pages/Login";
import OrderForm from "./pages/OrderForm";
import OrderPage from "./pages/OrderPage";
import Orders from "./pages/Orders";
import Setup from "./pages/Setup";
import Users from "./pages/Users";
import { SessionContext } from "./session";

type Gate = { needsSetup: boolean; me: Me | null; error: string | null };

function Gatekeeper() {
  const [gate, setGate] = useState<Gate | null>(null);
  const location = useLocation();

  const load = useCallback(async () => {
    try {
      const { needsSetup } = await api<{ needsSetup: boolean }>("/setup/status");
      if (needsSetup) return setGate({ needsSetup, me: null, error: null });
      try {
        setGate({ needsSetup, me: await api<Me>("/me"), error: null });
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) setGate({ needsSetup, me: null, error: null });
        else throw e;
      }
    } catch (e) {
      setGate({ needsSetup: false, me: null, error: (e as Error).message });
    }
  }, []);

  useEffect(() => {
    // Initial check of setup + login state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const onLoggedOut = () => setGate((g) => (g ? { ...g, me: null } : g));
    window.addEventListener("mo:logged-out", onLoggedOut);
    return () => window.removeEventListener("mo:logged-out", onLoggedOut);
  }, [load]);

  if (!gate) return <p className="muted center">Loading…</p>;
  if (gate.error) {
    return (
      <div className="narrow">
        <p className="error">{gate.error}</p>
        <button type="button" onClick={() => void load()}>
          Try again
        </button>
      </div>
    );
  }

  const path = location.pathname;
  if (gate.needsSetup) {
    if (path !== "/setup") return <Navigate to="/setup" replace />;
    return <Setup onDone={load} />;
  }
  if (!gate.me) {
    if (path === "/forgot") return <ForgotPassword />;
    if (path !== "/login") return <Navigate to="/login" replace state={{ from: path }} />;
    return <Login onDone={load} />;
  }
  if (path === "/setup" || path === "/login" || path === "/forgot") return <Navigate to="/" replace />;

  return (
    <SessionContext.Provider value={{ me: gate.me, refresh: load }}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="customers" element={<Customers />} />
          <Route path="customers/new" element={<CustomerForm />} />
          <Route path="customers/:id" element={<CustomerPage />} />
          <Route path="orders" element={<Orders />} />
          <Route path="orders/new" element={<OrderForm />} />
          <Route path="orders/:id" element={<OrderPage />} />
          <Route path="users" element={<Users />} />
          <Route path="backup" element={<Backup />} />
          <Route path="*" element={<p>That page doesn't exist.</p>} />
        </Route>
      </Routes>
    </SessionContext.Provider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Gatekeeper />
    </BrowserRouter>
  );
}
