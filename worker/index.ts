import { Hono } from "hono";
import versionInfo from "../version.json";
import type { Env } from "./env";

export type { Env } from "./env";

const app = new Hono<{ Bindings: Env }>();
const api = new Hono<{ Bindings: Env }>();

api.get("/health", (c) => c.json({ ok: true, version: versionInfo.version }));

app.route("/api", api);

export default app;
