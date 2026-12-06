export const DEMO_OWNER: { name: string; email: string; password: string };
export const DEMO_STAFF: { name: string; email: string; password: string };
type Hash = { hash: string; salt: string; iterations: number };
export function seedStatements(opts: { today: string; owner: Hash; staff: Hash }): string[];
