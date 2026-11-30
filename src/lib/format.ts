import type { AssetClass, Currency, Exchange, RateKind } from "@/lib/portfolio/types";

export function todayISO(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function formatDate(iso: string) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  const date = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function parseNum(raw: string): number | null {
  const s = raw.trim().replace(/\s/g, "");
  if (!s) return null;
  let normalized = s;
  if (s.includes(",") && s.includes(".")) normalized = s.replace(/,/g, "");
  else if (s.includes(",")) normalized = s.replace(",", ".");
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

export function roundQuote(n: number) {
  return Math.round(n * 10_000) / 10_000;
}

export function round(n: number, dp = 8) {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

export function formatShares(n: number) {
  const whole = Math.abs(n - Math.round(n)) < 1e-6;
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: whole ? 0 : 4,
  }).format(whole ? Math.round(n) : n);
}

export function formatMoney(amount: number, currency: Currency, digits?: number) {
  const abs = Math.abs(amount);
  const fraction = digits ?? (abs >= 1000 ? 0 : 2);
  const formatted = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: fraction,
    maximumFractionDigits: fraction,
  }).format(abs);
  return amount < 0 ? `−${formatted}` : formatted;
}

export function formatSignedMoney(amount: number, currency: Currency, digits?: number) {
  const body = formatMoney(Math.abs(amount), currency, digits);
  if (amount > 0) return `+${body}`;
  if (amount < 0) return `−${body}`;
  return body;
}

export function formatPrice(n: number, currency: Currency) {
  const fraction = n >= 100 ? 2 : 4;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: 2,
    maximumFractionDigits: fraction,
  }).format(n);
}

export function formatPct(fraction: number | null) {
  if (fraction == null || !Number.isFinite(fraction)) return "—";
  const pct = Math.abs(fraction * 100);
  const body = `${pct.toFixed(pct >= 100 ? 0 : 1)}%`;
  if (fraction > 0) return `+${body}`;
  if (fraction < 0) return `−${body}`;
  return body;
}

export function formatPlainPct(points: number) {
  const sign = points > 0 ? "+" : points < 0 ? "−" : "";
  return `${sign}${Math.abs(points).toFixed(2)}%`;
}

export const assetClassLabel: Record<AssetClass, string> = {
  stock: "Stock",
  etf: "ETF",
  bond: "Bond",
  fund: "Fund",
  money_market: "Money market",
  other: "Other",
};

export const exchangeLabel: Record<Exchange, string> = {
  TASE: "TASE",
  NYSE: "NYSE",
  NASDAQ: "NASDAQ",
  ARCA: "NYSE Arca",
  LSE: "LSE",
  OTHER: "Other",
};

export const rateKindLabel: Record<RateKind, string> = {
  fixed: "Fixed",
  prime: "Prime-linked",
  cpi: "CPI-linked",
  adjusted: "Adjusted",
};
