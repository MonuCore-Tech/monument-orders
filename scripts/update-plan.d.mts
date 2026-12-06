export function isIgnored(path: string): boolean;
export function isWorkflow(path: string): boolean;
export function planUpdate(
  oldRel: Map<string, Uint8Array>,
  newRel: Map<string, Uint8Array>,
  mine: Map<string, Uint8Array>,
): { write: Map<string, Uint8Array>; remove: string[]; conflicts: string[]; workflowChanges: string[] };
export function compareVersions(a: string, b: string): number;
