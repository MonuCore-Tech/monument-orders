import type { D1Migration } from "cloudflare:test";
import type { Env as WorkerEnv } from "../worker/env";

type TestEnv = WorkerEnv & { TEST_MIGRATIONS: D1Migration[] };

declare global {
  namespace Cloudflare {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface Env extends TestEnv {}
  }
}
