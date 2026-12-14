import type { BookData, Holding } from "@/lib/portfolio/types";

/**
 * Tel Aviv funds are quoted in agorot. A quote of 123.45 is 1.2345 shekels.
 * Prices already under 50 are shekels and must not be divided again.
 */
const AGOROT_FLOOR = 50;

export function isIsraeliEtf(holding: Pick<Holding, "exchange" | "assetClass" | "currency" | "symbol" | "name">) {
  if (holding.currency !== "ILS") return false;
  const onTase = holding.exchange === "TASE" || /^\d{5,}$/.test(holding.symbol ?? "");
  if (!onTase) return false;
  if (
    holding.assetClass === "etf" ||
    holding.assetClass === "fund" ||
    holding.assetClass === "money_market"
  ) {
    return true;
  }
  return /סל|תעודת|etf|ktf|ttf|מחקה|כספית/i.test(holding.name ?? "");
}

export function shekelQuote(price: number): number {
  if (!Number.isFinite(price) || Math.abs(price) < AGOROT_FLOOR) return price;
  return Math.round((price / 100) * 1e6) / 1e6;
}

function shekelOrNull(price: number | null) {
  return price == null ? null : shekelQuote(price);
}

export function applyAgorotScale<T extends Pick<BookData, "holdings" | "lots" | "sales">>(book: T): T {
  const ids = new Set(book.holdings.filter(isIsraeliEtf).map((holding) => holding.id));
  if (!ids.size) return book;
  return {
    ...book,
    holdings: book.holdings.map((holding) =>
      ids.has(holding.id) && holding.priceSource !== "themarker"
        ? { ...holding, lastClose: shekelOrNull(holding.lastClose), priorClose: shekelOrNull(holding.priorClose) }
        : holding,
    ),
    lots: book.lots.map((lot) =>
      ids.has(lot.holdingId) ? { ...lot, costPerShare: shekelQuote(lot.costPerShare) } : lot,
    ),
    sales: book.sales.map((sale) =>
      ids.has(sale.holdingId) ? { ...sale, pricePerShare: shekelQuote(sale.pricePerShare) } : sale,
    ),
  };
}

export function bookInShekels<T extends BookData>(book: T): T {
  const scaled = applyAgorotScale(book);
  return { ...book, ...scaled };
}
