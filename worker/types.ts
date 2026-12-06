import type { Env } from "./env";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: "owner" | "staff";
};

export type AppEnv = {
  Bindings: Env;
  Variables: { user: SessionUser };
};

export function now(): string {
  return new Date().toISOString();
}

export function newId(): string {
  return crypto.randomUUID();
}
