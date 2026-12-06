import { defineConfig } from "drizzle-kit";

// Only used to generate migration files (`npm run db:generate`).
// Migrations are applied by Wrangler, never by drizzle-kit.
export default defineConfig({
  dialect: "sqlite",
  schema: "./worker/db/schema.ts",
  out: "./drizzle",
});
