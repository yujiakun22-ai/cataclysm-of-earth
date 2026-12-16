export function logOps(tag: string, fields: Record<string, string | number | boolean | undefined>): void {
  if (process.env.VITEST) return;
  const parts = Object.entries(fields)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}=${v}`);
  console.log(`[${tag}] ${parts.join(' ')}`);
}
