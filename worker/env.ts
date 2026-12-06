export type Env = {
  DB: D1Database;
  /** Attachment storage (Workers KV). */
  FILES: KVNamespace;
  SETUP_CODE: string;
  ASSETS: Fetcher;
};
