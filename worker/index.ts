import { Hono } from "hono";
import versionInfo from "../version.json";
import { HttpError, sameOriginForChanges } from "./middleware";
import { attachments as attachmentsRoutes, orderAttachments } from "./routes/attachments";
import authRoutes from "./routes/auth";
import backupRoutes from "./routes/backup";
import customersRoutes from "./routes/customers";
import dashboardRoutes from "./routes/dashboard";
import ordersRoutes, { payments as paymentsRoutes } from "./routes/orders";
import usersRoutes from "./routes/users";
import versionRoutes from "./routes/version";
import type { AppEnv } from "./types";

export type { Env } from "./env";

const api = new Hono<AppEnv>();

api.use("*", sameOriginForChanges);
api.use("*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
});

api.get("/health", (c) => c.json({ ok: true, version: versionInfo.version }));
api.route("/", authRoutes);
api.route("/users", usersRoutes);
api.route("/customers", customersRoutes);
api.route("/orders", ordersRoutes);
api.route("/orders", orderAttachments);
api.route("/attachments", attachmentsRoutes);
api.route("/payments", paymentsRoutes);
api.route("/dashboard", dashboardRoutes);
api.route("/version", versionRoutes);
api.route("/", backupRoutes);

api.notFound((c) => c.json({ error: "Not found." }, 404));
api.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message }, err.status);
  console.error(err);
  return c.json({ error: "Something went wrong. Please try again." }, 500);
});

const app = new Hono<AppEnv>();
app.route("/api", api);

export default app;
