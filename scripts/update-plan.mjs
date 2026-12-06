// Decides how to move a shop's copy from one release to the next, file by file.
// No imports, so it runs anywhere (Node scripts, GitHub Actions, tests).
//
// For each file we compare three versions: the old release (what the shop
// started from), the new release, and the shop's copy ("mine").
// - The release didn't change it        → keep the shop's copy.
// - The shop didn't change it           → take the new release's copy.
// - Both changed it the same way        → nothing to do.
// - Both changed it differently         → conflict: a person has to decide.
// Workflow files (.github/workflows) are never written: GitHub's built-in token
// isn't allowed to change them, so changes there are reported instead.

/** Paths the updater never reads or writes. */
export function isIgnored(path) {
  return (
    /^(\.git|node_modules|data|backups|dist|\.wrangler|\.dryrun|test-results|playwright-report)(\/|$)/.test(path) ||
    /^\.dev\.vars(?!\.example$)/.test(path) ||
    /^\.env/.test(path)
  );
}

export function isWorkflow(path) {
  return path.startsWith(".github/workflows/");
}

function same(a, b) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * @param {Map<string, Uint8Array>} oldRel files in the release the shop is on
 * @param {Map<string, Uint8Array>} newRel files in the new release
 * @param {Map<string, Uint8Array>} mine   the shop's files
 * @returns {{ write: Map<string, Uint8Array>, remove: string[], conflicts: string[], workflowChanges: string[] }}
 */
export function planUpdate(oldRel, newRel, mine) {
  const write = new Map();
  const remove = [];
  const conflicts = [];
  const workflowChanges = [];
  const paths = new Set([...oldRel.keys(), ...newRel.keys()]);
  for (const path of [...paths].sort()) {
    if (isIgnored(path)) continue;
    const o = oldRel.get(path);
    const n = newRel.get(path);
    const m = mine.get(path);
    if (same(o, n)) continue; // release didn't touch it
    if (same(m, n)) continue; // already matches
    if (isWorkflow(path)) {
      workflowChanges.push(path);
      continue;
    }
    if (same(m, o)) {
      if (n === undefined) remove.push(path);
      else write.set(path, n);
      continue;
    }
    conflicts.push(path);
  }
  return { write, remove, conflicts, workflowChanges };
}

/** "0.10.2" > "0.9.9". Returns 1, 0 or -1. Ignores a leading "v". */
export function compareVersions(a, b) {
  const pa = String(a).replace(/^v/, "").split(/[.+-]/).slice(0, 3).map(Number);
  const pb = String(b).replace(/^v/, "").split(/[.+-]/).slice(0, 3).map(Number);
  for (let i = 0; i < 3; i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}
