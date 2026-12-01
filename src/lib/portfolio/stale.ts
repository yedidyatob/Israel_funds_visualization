import type { Holding } from "@/lib/portfolio/types";

/** A close older than this many days is flagged. Four days covers a weekend plus one market holiday. */
export const STALE_AFTER_DAYS = 4;

function daysSince(date: string, today: string) {
  const ms = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/** Short note when a holding's price should not be trusted, or null when it is fine. */
export function stalePriceNote(holding: Holding, failedIds: string[], today: string): string | null {
  if (holding.lastClose == null) return null;
  if (failedIds.includes(holding.id)) {
    return holding.priceAsOf
      ? `Refresh failed, price from ${holding.priceAsOf}`
      : "Refresh failed, price may be out of date";
  }
  if (!holding.priceAsOf) return "Price date unknown, refresh to update";
  const age = daysSince(holding.priceAsOf, today);
  if (age > STALE_AFTER_DAYS) return `Stale price, ${age} days old`;
  return null;
}
