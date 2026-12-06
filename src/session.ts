import { createContext, useContext } from "react";
import type { Me } from "./api";

export type Session = { me: Me; refresh: () => Promise<void> };

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession outside a logged-in page");
  return s;
}

export function useMe(): Me {
  return useSession().me;
}
