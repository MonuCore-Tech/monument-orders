import { describe, expect, it } from "vitest";
import { compareVersions, planUpdate } from "../scripts/update-plan.mjs";

const t = (s: string) => new TextEncoder().encode(s);
const files = (o: Record<string, string>) => new Map(Object.entries(o).map(([k, v]) => [k, t(v)]));

describe("automatic update plan", () => {
  it("takes release changes, keeps shop changes, and flags clashes", () => {
    const oldRel = files({
      "worker/index.ts": "v1",
      "shared/statuses.ts": "statuses v1",
      "wrangler.jsonc": "config v1",
      "README.md": "readme v1",
      "src/old.ts": "gone soon",
      "src/custom-kept.ts": "orig",
    });
    const newRel = files({
      "worker/index.ts": "v2",
      "shared/statuses.ts": "statuses v1",
      "wrangler.jsonc": "config v2",
      "README.md": "readme v2",
      "src/new.ts": "brand new",
      "src/custom-kept.ts": "orig",
    });
    const mine = files({
      "worker/index.ts": "v1", // untouched by shop → take v2
      "shared/statuses.ts": "statuses + Lettering", // shop edit, release didn't touch → keep
      "wrangler.jsonc": "config v1 + database id", // both changed → conflict
      "README.md": "readme v2", // already the same
      "src/old.ts": "gone soon", // removed upstream, untouched → remove
      "src/custom-kept.ts": "shop tweak", // shop change, release unchanged → keep
      "src/shop-only.ts": "shop's own file", // not in any release → keep
    });
    const plan = planUpdate(oldRel, newRel, mine);
    expect([...plan.write.keys()].sort()).toEqual(["src/new.ts", "worker/index.ts"]);
    expect(plan.remove).toEqual(["src/old.ts"]);
    expect(plan.conflicts).toEqual(["wrangler.jsonc"]);
    expect(plan.workflowChanges).toEqual([]);
  });

  it("never writes workflow files or local secrets and data", () => {
    const plan = planUpdate(
      files({ ".github/workflows/auto-update.yml": "a", ".dev.vars": "x", "data/v3/db": "1" }),
      files({ ".github/workflows/auto-update.yml": "b", ".dev.vars": "y", "data/v3/db": "2", ".dev.vars.example": "SETUP_CODE=" }),
      files({ ".github/workflows/auto-update.yml": "a", ".dev.vars": "SETUP_CODE=secret", "data/v3/db": "shop data" }),
    );
    expect(plan.workflowChanges).toEqual([".github/workflows/auto-update.yml"]);
    expect([...plan.write.keys()]).toEqual([".dev.vars.example"]);
    expect(plan.conflicts).toEqual([]);
  });

  it("compares versions by number", () => {
    expect(compareVersions("0.10.0", "0.9.9")).toBe(1);
    expect(compareVersions("v1.2.3", "1.2.3")).toBe(0);
    expect(compareVersions("1.0.0", "1.0.1")).toBe(-1);
  });
});
