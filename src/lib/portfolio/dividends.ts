import type { Dividend } from "./types.ts";

/**
 * Merge freshly imported market dividends for one holding.
 * Imported rows replace older imported rows with the same ex-date. A manual row blocks an incoming row
 * on its own ex-date and on the ex-date it was imported with (importKey), so an edited row is never re-created.
 */
export function mergeYahooDividends(existing: Dividend[], holdingId: string, incoming: Dividend[]): Dividend[] {
  const blocked = new Set<string>();
  for (const row of existing) {
    if (row.holdingId !== holdingId || row.source !== "manual") continue;
    blocked.add(row.exDate);
    if (row.importKey) blocked.add(row.importKey);
  }
  const kept = existing.filter(
    (row) =>
      !(row.holdingId === holdingId && row.source === "yahoo" && incoming.some((next) => next.exDate === row.exDate)),
  );
  return [...kept, ...incoming.filter((row) => !blocked.has(row.exDate))];
}
