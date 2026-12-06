export type Env = {
  DB: D1Database;
  /** Attachment storage (Workers KV). */
  FILES: KVNamespace;
  SETUP_CODE: string;
  ASSETS: Fetcher;
  /** Optional: where to look for new versions, instead of `repo` in version.json (used by tests). */
  UPDATE_REPO?: string;
};
