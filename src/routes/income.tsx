import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useUi } from "@/components/shell";
import { Button } from "@/components/ui";
import { formatDate, formatMoney, formatShares, formatSignedMoney, todayISO } from "@/lib/format";
import { bookInShekels } from "@/lib/portfolio/agorot";
import { depositValue, saleEconomic, saleRealized, summarize } from "@/lib/portfolio/calc";
import { convertAmount, economicGain, fxFromSettings } from "@/lib/portfolio/fx";
import { useBook } from "@/lib/portfolio/store";
import type { Currency } from "@/lib/portfolio/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/income")({
  component: IncomePage,
});

function IncomePage() {
  const book = useBook();
  const ui = useUi();
  const summary = summarize(book);
  const display = summary.display;
  const fx = fxFromSettings(book.settings);
  const [tab, setTab] = useState<"dividends" | "realized">("dividends");

  const shekel = bookInShekels(book);
  const today = todayISO();
  const redeemed = book.deposits
    .filter((deposit) => deposit.closedOn && deposit.closedOn <= today)
    .sort((a, b) => ((a.closedOn ?? "") < (b.closedOn ?? "") ? 1 : -1))
    .map((deposit) => {
      const value = depositValue(deposit, book.settings.primeRate, today);
      const gain = economicGain(deposit.principal, value, deposit.currency, display, deposit.openedOn, deposit.closedOn ?? today, fx);
      return { deposit, gain };
    });
  const dividends = book.dividends.slice().sort((a, b) => (a.exDate < b.exDate ? 1 : -1));
  const sales = shekel.sales
    .slice()
    .sort((a, b) => (a.soldOn < b.soldOn ? 1 : -1))
    .map((sale) => {
      const lot = shekel.lots.find((row) => row.id === sale.lotId);
      const holding = shekel.holdings.find((row) => row.id === sale.holdingId);
      return { sale, lot, holding };
    })
    .filter((row) => row.lot && row.holding);

  return (
    <div>
      <h2 className="font-display text-3xl">Income</h2>
      <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line">
        <div className="bg-surface p-3">
          <p className="text-xs text-muted">Dividends, all time</p>
          <p className="mt-1 font-medium tabular-nums">{formatMoney(summary.dividends, summary.display)}</p>
        </div>
        <div className="bg-surface p-3">
          <p className="text-xs text-muted">Realized gains</p>
          <p className={cn("mt-1 font-medium tabular-nums", summary.realized >= 0 ? "text-gain" : "text-loss")}>
            {formatSignedMoney(summary.realized, summary.display)}
          </p>
          <p className="mt-1 text-xs tabular-nums text-muted">
            Sales {formatSignedMoney(summary.realizedSales, summary.display)} · Deposits{" "}
            {formatSignedMoney(summary.realizedDeposits, summary.display)}
          </p>
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          className={cn("h-11 flex-1 rounded-md text-sm", tab === "dividends" ? "bg-primary text-primary-fg" : "border border-line bg-surface")}
          onClick={() => setTab("dividends")}
        >
          Dividends
        </button>
        <button
          type="button"
          className={cn("h-11 flex-1 rounded-md text-sm", tab === "realized" ? "bg-primary text-primary-fg" : "border border-line bg-surface")}
          onClick={() => setTab("realized")}
        >
          Realized
        </button>
      </div>

      {tab === "dividends" ? (
        <>
          <div className="mt-4 flex gap-2">
            <Button variant="ghost" onClick={() => ui.open({ name: "dividend" })}>
              Add
            </Button>
          </div>
          <CurrencyTotals
            rows={dividends.map((row) => ({ currency: row.currency, amount: row.perShare * row.shares }))}
          />
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {dividends.map((dividend) => {
              const holding = book.holdings.find((row) => row.id === dividend.holdingId);
              const gross = dividend.perShare * dividend.shares;
              const net = gross - dividend.tax;
              const when = dividend.payDate || dividend.exDate;
              const netDisplay = convertAmount(gross, dividend.currency, display, when, fx);
              return (
                <li key={dividend.id} className="flex items-baseline justify-between gap-3 py-3 text-sm">
                  <span className="min-w-0">
                    <span className="block font-medium">{holding?.symbol ?? "Unknown"}</span>
                    <span className="text-muted">
                      {formatDate(dividend.exDate)} · {formatShares(dividend.shares)} shares
                    </span>
                    {dividend.tax > 0 && (
                      <span className="block text-muted">
                        Tax withheld {formatMoney(dividend.tax, dividend.currency, 2)} · Net received {formatMoney(net, dividend.currency, 2)}
                      </span>
                    )}
                  </span>
                  <span className="text-right">
                    <span className="block tabular-nums">{formatMoney(netDisplay, display, 2)}</span>
                    {dividend.currency !== display && (
                      <span className="block text-xs tabular-nums text-muted">{formatMoney(gross, dividend.currency, 2)}</span>
                    )}
                    <button
                      type="button"
                      className="py-2 text-primary"
                      onClick={() => ui.open({ name: "dividend", holdingId: dividend.holdingId, dividendId: dividend.id })}
                    >
                      Edit
                    </button>
                  </span>
                </li>
              );
            })}
            {!dividends.length && <li className="py-6 text-sm text-muted">No dividends yet.</li>}
          </ul>
        </>
      ) : (
        <>
          <CurrencyTotals
            rows={sales.map((row) => ({
              currency: row.holding!.currency,
              amount: saleRealized(row.lot!, row.sale),
            }))}
          />
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {sales.map(({ sale, lot, holding }) => {
              const gain = saleRealized(lot!, sale);
              const gainDisplay = saleEconomic(lot!, sale, holding!.currency, display, fx);
              return (
                <li key={sale.id} className="flex items-baseline justify-between gap-3 py-3 text-sm">
                  <span>
                    <span className="block font-medium">{holding!.symbol}</span>
                    <span className="text-muted">
                      {formatDate(sale.soldOn)} · {formatShares(sale.shares)} from {formatDate(lot!.acquiredOn)}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className={cn("block tabular-nums", gainDisplay >= 0 ? "text-gain" : "text-loss")}>
                      {formatSignedMoney(gainDisplay, display, 2)}
                    </span>
                    {holding!.currency !== display && (
                      <span className="block text-xs tabular-nums text-muted">
                        {formatSignedMoney(gain, holding!.currency, 2)}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
            {!sales.length && <li className="py-6 text-sm text-muted">No sales yet.</li>}
          </ul>
          <h3 className="mt-6 text-sm font-medium">Redeemed deposits</h3>
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {redeemed.map(({ deposit, gain }) => (
              <li key={deposit.id} className="flex items-baseline justify-between gap-3 py-3 text-sm">
                <span>
                  <span className="block font-medium">{deposit.name || deposit.bank}</span>
                  <span className="text-muted">
                    {formatDate(deposit.openedOn)} to {formatDate(deposit.closedOn ?? today)}
                  </span>
                </span>
                <span className={cn("tabular-nums", gain >= 0 ? "text-gain" : "text-loss")}>
                  {formatSignedMoney(gain, display, 2)}
                </span>
              </li>
            ))}
            {!redeemed.length && <li className="py-6 text-sm text-muted">No redeemed deposits yet.</li>}
          </ul>
        </>
      )}
    </div>
  );
}

function CurrencyTotals({ rows }: { rows: Array<{ currency: Currency; amount: number }> }) {
  const totals = new Map<Currency, number>();
  for (const row of rows) totals.set(row.currency, (totals.get(row.currency) ?? 0) + row.amount);
  if (!totals.size) return null;
  return (
    <p className="mt-4 text-sm text-muted">
      {[...totals.entries()].map(([currency, amount]) => (
        <span key={currency} className="mr-3 tabular-nums text-ink">
          {formatSignedMoney(amount, currency, 2)}
        </span>
      ))}
      in the line’s own currency
    </p>
  );
}
