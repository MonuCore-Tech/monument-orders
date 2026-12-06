// THE STATUS LIST: the steps an order moves through, in order.
//
// How to change it:
// - Rename a status: change its `label` only. Keep the `key` the same, because
//   existing orders are saved with the key.
// - Add a status: add a new line where it belongs, with a new key made of
//   lowercase letters and underscores (for example `lettering`).
// - Change a color: any CSS color works (for example "#2f6f4f").
// - `open: true` means the order is still being worked on and shows on the
//   dashboard board. Only finished statuses should say `open: false`.
// - Don't delete a status that orders are using. If you do, those orders still
//   show the old key so nothing is lost, but it's tidier to rename instead.
//
// On a cloud install, edit this file on GitHub and commit; Cloudflare redeploys
// the app by itself in a minute or two.

export type Status = { key: string; label: string; color: string; open: boolean };

export const STATUSES: Status[] = [
  { key: "new", label: "New", color: "#5b6770", open: true },
  { key: "design", label: "Design", color: "#7a4fa0", open: true },
  { key: "proof_sent", label: "Proof Sent", color: "#b35c00", open: true },
  { key: "proof_approved", label: "Proof Approved", color: "#2f6f9f", open: true },
  { key: "stone_ordered", label: "Stone Ordered", color: "#8a6d1f", open: true },
  { key: "in_production", label: "In Production", color: "#a03a3a", open: true },
  { key: "ready_to_set", label: "Ready to Set", color: "#1f7a5c", open: true },
  { key: "installed", label: "Installed", color: "#3d6b2f", open: true },
  { key: "complete", label: "Complete", color: "#3a3f44", open: false },
];

export const FIRST_STATUS = STATUSES[0].key;

export function findStatus(key: string): Status | undefined {
  return STATUSES.find((s) => s.key === key);
}

export function statusLabel(key: string): string {
  return findStatus(key)?.label ?? key;
}

export function statusColor(key: string): string {
  return findStatus(key)?.color ?? "#5b6770";
}

/** Unknown keys (a status removed from the list) count as open, so they stay visible. */
export function isOpenStatus(key: string): boolean {
  return findStatus(key)?.open ?? true;
}
