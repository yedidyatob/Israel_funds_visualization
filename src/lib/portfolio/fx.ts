import type { Currency, FxSeries, Settings } from "@/lib/portfolio/types";

export type FxTable = {
  spotUsd: number;
  spotEur: number;
  spotGbp: number;
  usd: FxSeries;
  eur: FxSeries;
  gbp: FxSeries;
};

export type FxUpdate = {
  usdIls?: number | null;
  eurIls?: number | null;
  gbpIls?: number | null;
  primeRate?: number | null;
  asOf: string;
  usdHistory?: FxSeries;
  eurHistory?: FxSeries;
  gbpHistory?: FxSeries;
};

export function normalizeSeries(rows: unknown): FxSeries {
  const map = new Map<string, number>();
  if (!Array.isArray(rows)) return [];
  for (const row of rows) {
    let date = "";
    let rate = Number.NaN;
    if (Array.isArray(row) && row.length >= 2) {
      date = String(row[0] ?? "");
      rate = Number(row[1]);
    } else if (row && typeof row === "object") {
      const point = row as { date?: unknown; rate?: unknown };
      date = String(point.date ?? "");
      rate = Number(point.rate);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (!Number.isFinite(rate) || rate <= 0) continue;
    map.set(date, Math.round(rate * 10_000) / 10_000);
  }
  return [...map.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

function asSeries(value: FxSeries | undefined): FxSeries {
  if (!Array.isArray(value) || value.length === 0) return [];
  const first = value[0];
  const last = value[value.length - 1];
  if (
    Array.isArray(first) &&
    Array.isArray(last) &&
    typeof first[0] === "string" &&
    typeof last[0] === "string" &&
    first[0] <= last[0] &&
    typeof first[1] === "number"
  ) {
    return value;
  }
  return normalizeSeries(value);
}

export function fxFromSettings(settings: Settings): FxTable {
  return {
    spotUsd: settings.usdIls > 0 ? settings.usdIls : 1,
    spotEur: settings.eurIls > 0 ? settings.eurIls : 1,
    spotGbp: settings.gbpIls > 0 ? settings.gbpIls : 1,
    usd: asSeries(settings.fxUsd),
    eur: asSeries(settings.fxEur),
    gbp: asSeries(settings.fxGbp),
  };
}

/** Shekels per 1 unit on that date, or the earliest saved rate if the trade is older. */
export function rateOnOrBefore(series: FxSeries, date: string): number | null {
  if (!series.length || !date) return null;
  if (date < series[0][0]) return series[0][1];
  let lo = 0;
  let hi = series.length - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid][0] <= date) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return series[ans][1];
}

function fxSlot(currency: Currency, fx: FxTable): { spot: number; series: FxSeries } | null {
  if (currency === "USD") return { spot: fx.spotUsd, series: fx.usd };
  if (currency === "EUR") return { spot: fx.spotEur, series: fx.eur };
  if (currency === "GBP") return { spot: fx.spotGbp, series: fx.gbp };
  return null;
}

function ilsPer(currency: Currency, when: "spot" | string, fx: FxTable): number {
  if (currency === "ILS") return 1;
  const slot = fxSlot(currency, fx);
  const spot = slot && slot.spot > 0 ? slot.spot : 1;
  if (when === "spot" || !slot) return spot;
  return rateOnOrBefore(slot.series, when) ?? spot;
}

/** Convert an amount using one moment: "spot" for today, or a trade date. */
export function convertAmount(
  amount: number,
  from: Currency,
  to: Currency,
  when: "spot" | string,
  fx: FxTable,
): number {
  if (from === to || !Number.isFinite(amount)) return amount;
  const perTo = ilsPer(to, when, fx);
  if (!(perTo > 0)) return amount;
  return (amount * ilsPer(from, when, fx)) / perTo;
}

/**
 * Value in the display currency minus cost in the display currency.
 * Cost uses the buy-date rate. Value uses `valueWhen` (spot, or the sell date).
 */
export function economicGain(
  costNative: number,
  valueNative: number,
  native: Currency,
  display: Currency,
  costDate: string,
  valueWhen: "spot" | string,
  fx: FxTable,
): number {
  return (
    convertAmount(valueNative, native, display, valueWhen, fx) -
    convertAmount(costNative, native, display, costDate || "spot", fx)
  );
}

export function foreignGainsUseSpot(currencies: Iterable<Currency>, display: Currency, fx: FxTable): boolean {
  const involved = new Set<Currency>([display, ...currencies]);
  if (involved.size < 2) return false;
  for (const currency of involved) {
    const slot = fxSlot(currency, fx);
    if (slot && slot.series.length === 0) return true;
  }
  return false;
}

/** Shekel rate then and now, when the gain crosses into or out of shekels. */
export function rateCaption(
  native: Currency,
  display: Currency,
  costDate: string,
  valueWhen: "spot" | string,
  fx: FxTable,
): string | null {
  if (native === display) return null;
  const foreign: Currency | null =
    native !== "ILS" && display === "ILS" ? native : display !== "ILS" && native === "ILS" ? display : null;
  const mark = foreign === "USD" ? "$" : foreign === "EUR" ? "€" : foreign === "GBP" ? "£" : null;
  if (foreign && mark) {
    const slot = fxSlot(foreign, fx);
    if (!slot?.series.length) return null;
    const then = convertAmount(1, foreign, "ILS", costDate, fx);
    const now = convertAmount(1, foreign, "ILS", valueWhen, fx);
    return `₪${then.toFixed(3)}/${mark} then, ₪${now.toFixed(3)} now`;
  }
  if (fxSlot(native, fx)?.series.length === 0 || fxSlot(display, fx)?.series.length === 0) return null;
  const then = convertAmount(1, native, display, costDate, fx);
  const now = convertAmount(1, native, display, valueWhen, fx);
  return `${then.toFixed(4)} then, ${now.toFixed(4)} now`;
}
