import { useCallback, useEffect, useState } from "react";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

type Opts = { method?: string; body?: unknown };

export async function api<T = unknown>(path: string, opts: Opts = {}): Promise<T> {
  const init: RequestInit = { method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"), credentials: "same-origin" };
  if (opts.body instanceof FormData) {
    init.body = opts.body;
  } else if (opts.body instanceof Uint8Array || opts.body instanceof Blob) {
    init.body = opts.body as BodyInit;
    init.headers = { "content-type": "application/octet-stream" };
  } else if (opts.body !== undefined) {
    init.body = JSON.stringify(opts.body);
    init.headers = { "content-type": "application/json" };
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, init);
  } catch {
    throw new ApiError(0, "Can't reach the app. Check the internet connection and try again.");
  }
  if (!res.ok) {
    let message = "Something went wrong. Please try again.";
    try {
      const j = (await res.json()) as { error?: string };
      if (j.error) message = j.error;
    } catch {
      // not JSON
    }
    if (res.status === 401 && path !== "/login" && path !== "/me") {
      window.dispatchEvent(new Event("mo:logged-out"));
    }
    throw new ApiError(res.status, message);
  }
  const type = res.headers.get("content-type") ?? "";
  return (type.includes("application/json") ? await res.json() : await res.arrayBuffer()) as T;
}

/** Loads `path` and keeps the result. Call reload() after a change. */
export function useApi<T>(path: string | null) {
  const [state, setState] = useState<{ data: T | null; error: string | null; path: string | null }>({
    data: null,
    error: null,
    path: null,
  });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    api<T>(path).then(
      (data) => !cancelled && setState({ data, error: null, path }),
      (e: Error) => !cancelled && setState((s) => ({ data: s.path === path ? s.data : null, error: e.message, path })),
    );
    return () => {
      cancelled = true;
    };
  }, [path, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const fresh = state.path === path;
  return { data: fresh ? state.data : null, error: fresh ? state.error : null, loading: !fresh, reload };
}

// ---- shapes returned by the API ------------------------------------------

export type Me = {
  id: string;
  name: string;
  email: string;
  role: "owner" | "staff";
  shop: { name: string; timezone: string };
};

export type Person = { id: string; name: string };

export type User = { id: string; name: string; email: string; role: "owner" | "staff"; disabled: boolean };

export type Deceased = {
  id: string;
  customer_id: string;
  name: string;
  birth_date: string | null;
  death_date: string | null;
  cemetery_name: string | null;
  cemetery_city: string | null;
  cemetery_section_lot: string | null;
};

export type Customer = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  deleted_at: string | null;
};

export type CustomerListItem = Customer & { order_count: number; deceased_names: string | null };

export type OrderListItem = {
  id: string;
  number: string;
  customer_id: string;
  customer_name: string;
  deceased_name: string | null;
  product_type: string;
  status: string;
  order_date: string;
  total_cents: number;
  balance_cents: number;
  cemetery_approval: string;
  deleted_at: string | null;
};

export type CustomerPageData = {
  customer: Customer;
  deceased: Deceased[];
  orders: Pick<OrderListItem, "id" | "number" | "status" | "product_type" | "order_date" | "total_cents" | "balance_cents" | "deceased_name">[];
};

export type Order = {
  id: string;
  number: string;
  customer_id: string;
  deceased_id: string | null;
  order_date: string;
  salesperson_id: string | null;
  product_type: string;
  granite_color: string | null;
  size: string | null;
  design_notes: string | null;
  status: string;
  cemetery_approval: string;
  total_cents: number;
  deleted_at: string | null;
};

export type Payment = {
  id: string;
  paid_on: string;
  amount_cents: number;
  method: string;
  is_deposit: boolean;
  voided_at: string | null;
};

export type Attachment = {
  id: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  created_at: string;
  deleted_at: string | null;
  uploaded_by_name: string | null;
};

export type ActivityRow = {
  id: string;
  at: string;
  kind: string;
  field: string | null;
  old_value: string | null;
  new_value: string | null;
  note: string | null;
  user_name: string | null;
};

export type OrderPageData = {
  order: Order;
  customer: Customer;
  deceased: Deceased | null;
  salesperson: Person | null;
  payments: Payment[];
  attachments: Attachment[];
  activity: ActivityRow[];
  paid_cents: number;
  balance_cents: number;
};

export type OrderCard = {
  id: string;
  number: string;
  customerName: string;
  productType: string;
  status: string;
  balanceCents: number;
  orderDate: string;
};

export type DashboardData = {
  byStatus: { key: string; label: string; color: string; orders: OrderCard[] }[];
  balanceDue: { orders: OrderCard[]; totalCents: number };
  awaitingProof: OrderCard[];
};
