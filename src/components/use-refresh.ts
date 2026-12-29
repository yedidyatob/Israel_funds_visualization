import { useCallback, useState } from "react";
import { eligibleShares } from "@/lib/portfolio/calc";
import { assetOf } from "@/lib/portfolio/transfer";
import { fetchDividends, refreshQuotes } from "@/lib/quotes.functions";
import { useBook } from "@/lib/portfolio/store";
import type { Holding, MarketPriceSource } from "@/lib/portfolio/types";

async function refreshTargets(targets: Holding[], announce: boolean) {
  const { applyQuotes, updateHolding, setNotice } = useBook.getState();
  if (!targets.length) {
    // Nothing to fetch. Only explain it when the book already holds something
    // else (deposits, pensions); a brand-new empty book shows the onboarding card.
    if (announce && useBook.getState().holdings.length > 0) {
      setNotice("Add a holding, then refresh its close.");
    }
    return;
  }
  const result = await refreshQuotes({
    data: {
      items: targets.map((holding) => ({
        holdingId: holding.id,
        symbol: holding.symbol,
        exchange: holding.exchange,
        quoteSymbol: holding.quoteSymbol,
        currency: holding.currency,
        assetClass: holding.assetClass,
        name: holding.name,
      })),
    },
  });
  const good = result.quotes.filter(
    (quote): quote is typeof quote & { price: number; source: MarketPriceSource } =>
      quote.ok && quote.price != null && quote.source != null,
  );
  useBook.getState().setFailedQuotes(
    targets.map((holding) => holding.id),
    targets.filter((holding) => !good.some((quote) => quote.holdingId === holding.id)).map((holding) => holding.id),
  );
  applyQuotes(
    good.map((quote) => ({
      holdingId: quote.holdingId,
      price: quote.price,
      prior: quote.prior,
      asOf: quote.asOf,
      source: quote.source,
    })),
    result.fx,
  );
  for (const quote of result.quotes) {
    const holding = targets.find((row) => row.id === quote.holdingId);
    if (!holding) continue;
    const patch: Partial<Holding> = {};
    if (quote.exchange && quote.currency) {
      patch.exchange = quote.exchange;
      patch.currency = quote.currency;
    }
    if (quote.quoteSymbol) patch.quoteSymbol = quote.quoteSymbol;
    if (quote.name && (holding.name === holding.symbol || holding.name.trim() === "")) {
      patch.name = quote.name;
      patch.assetClass = assetOf(holding.symbol, quote.name);
    }
    if (Object.keys(patch).length) updateHolding(holding.id, patch);
  }
  const fresh = useBook.getState().holdings.filter((holding) => targets.some((row) => row.id === holding.id));
  await syncDividends(fresh);
  if (!announce) return;
  const failed = targets.filter((holding) => !good.some((quote) => quote.holdingId === holding.id));
  const cached = failed.filter((holding) => holding.lastClose != null).map((holding) => holding.symbol);
  const missing = failed.filter((holding) => holding.lastClose == null).map((holding) => holding.symbol);
  const fxNote = result.fx?.usdHistory?.length || result.fx?.gbpHistory?.length || result.fx?.eurHistory?.length
    ? ""
    : " Historical exchange rates did not load, so gains use today's rate.";
  const closeNote = failed.length ? `Fetched ${good.length} of ${targets.length} closes.` : "Closes fetched.";
  const cachedNote = cached.length ? ` Using saved prices for: ${cached.join(", ")}.` : "";
  const missingNote = missing.length ? ` No close available for: ${missing.join(", ")}.` : "";
  setNotice(`${closeNote}${cachedNote}${missingNote}${fxNote}`);
}

export function refreshNewHolding(holding: Holding) {
  void refreshTargets([holding], false).catch((error: unknown) => {
    useBook.getState().setNotice(error instanceof Error ? error.message : "Couldn't look up that symbol.");
  });
}

export function useRefreshQuotes() {
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const { holdings } = useBook.getState();
    setBusy(true);
    try {
      await refreshTargets(holdings, true);
    } catch (error) {
      useBook.getState().setNotice(error instanceof Error ? error.message : "Couldn't refresh closes.");
    } finally {
      setBusy(false);
    }
  }, []);

  return { refresh, busy };
}

async function syncDividends(holdings: Holding[]) {
  for (const holding of holdings) {
    if (/^\d+$/.test(holding.symbol) && !holding.quoteSymbol) continue;
    try {
      const result = await fetchDividends({
        data: { symbol: holding.symbol, exchange: holding.exchange, quoteSymbol: holding.quoteSymbol },
      });
      const state = useBook.getState();
      const rows = result.events.flatMap((event) => {
        const shares = eligibleShares(state.lots, state.sales, holding.id, event.exDate);
        if (shares <= 1e-8) return [];
        return [
          {
            id: crypto.randomUUID(),
            holdingId: holding.id,
            exDate: event.exDate,
            payDate: event.exDate,
            perShare: event.perShare,
            shares,
            currency: holding.currency,
            tax: 0,
            source: "yahoo" as const,
          },
        ];
      });
      if (rows.length) state.replaceYahooDividends(holding.id, rows);
    } catch {
      /* A missing dividend feed should not fail the price refresh. */
    }
  }
}