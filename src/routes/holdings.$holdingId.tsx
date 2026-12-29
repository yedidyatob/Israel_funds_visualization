import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useUi } from "@/components/shell";
import { Button } from "@/components/ui";
import {
  assetClassLabel,
  exchangeLabel,
  formatDate,
  formatMoney,
  formatPct,
  formatPrice,
  formatShares,
  formatSignedMoney,
  todayISO,
} from "@/lib/format";
import { bookInShekels } from "@/lib/portfolio/agorot";
import { holdingStats, lotBaseCost, lotOpenCost, lotRealizedEconomic, lotUnrealized, lotUnrealizedEconomic, openShares } from "@/lib/portfolio/calc";
import { convertAmount, fxFromSettings, rateCaption, type FxTable } from "@/lib/portfolio/fx";
import { stalePriceNote } from "@/lib/portfolio/stale";
import { useBook } from "@/lib/portfolio/store";
import type { Currency } from "@/lib/portfolio/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/holdings/$holdingId")({
  component: HoldingPage,
});

function HoldingPage() {
  const { holdingId } = Route.useParams();
  const book = useBook();
  const holding = book.holdings.find((row) => row.id === holdingId);
  const ui = useUi();
  const removeLot = useBook((state) => state.removeLot);
  const removeSale = useBook((state) => state.removeSale);
  const removeHolding = useBook((state) => state.removeHolding);
  const removeDividend = useBook((state) => state.removeDividend);
  const [showClosed, setShowClosed] = useState(false);

  if (!holding) {
    return (
      <div>
        <p>That holding isn’t in the portfolio.</p>
        <Link to="/holdings" className="text-primary">
          Back to holdings
        </Link>
      </div>
    );
  }

  const shekel = bookInShekels(book);
  const shown = shekel.holdings.find((row) => row.id === holding.id) ?? holding;
  const lots = shekel.lots
    .filter((lot) => lot.holdingId === holding.id)
    .slice()
    .sort((a, b) => (a.acquiredOn < b.acquiredOn ? 1 : -1));
  const openLots = lots.filter((lot) => openShares(lot, shekel.sales) > 1e-8);
  const closedLots = lots.filter((lot) => openShares(lot, shekel.sales) <= 1e-8);
  const stats = holdingStats(book, holding.id);
  const shares = stats?.shares ?? 0;
  const unrealized = stats?.unrealized ?? 0;
  const unrealizedDisplay = stats?.unrealizedDisplay ?? null;
  const realized = stats?.realized ?? 0;
  const realizedDisplay = stats?.realizedDisplay ?? 0;
  const display = book.settings.displayCurrency;
  const fx = fxFromSettings(book.settings);
  const dividends = book.dividends.filter((row) => row.holdingId === holding.id);
  const staleNote = stalePriceNote(holding, book.failedQuotes, todayISO());
  const priced = holding.lastClose != null && unrealizedDisplay != null;
  const day =
    shown.lastClose != null && shown.priorClose
      ? shown.lastClose / shown.priorClose - 1
      : null;

  return (
    <div>
      <Link to="/holdings" className="text-sm text-primary">
        All holdings
      </Link>
      <h2 className="mt-2 font-display text-4xl">{holding.symbol}</h2>
      {holding.name && holding.name !== holding.symbol && (
        <p className="text-muted" dir="auto">
          {holding.name}
        </p>
      )}
      <p className="mt-1 text-sm text-muted">
        {exchangeLabel[holding.exchange]} · {holding.currency} · {assetClassLabel[holding.assetClass]}
      </p>

      <div className="mt-4">
        <p className="text-sm text-muted">Position value</p>
        <p className="font-display text-4xl leading-none tabular-nums text-ink">
          {stats?.valueDisplay == null || shares <= 0 ? "—" : formatMoney(stats.valueDisplay, display)}
        </p>
        {display !== holding.currency && stats?.value != null && shares > 0 && (
          <p className="mt-1 text-sm tabular-nums text-muted">{formatMoney(stats.value, holding.currency)}</p>
        )}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line">
        <Metric label="Open shares" value={formatShares(shares)} />
        <Metric
          label="Last close"
          value={shown.lastClose == null ? "—" : formatPrice(shown.lastClose, holding.currency)}
          hint={day == null ? holding.priceSource ?? undefined : `Day ${formatPct(day)}`}
        />
        <Metric
          label={display === holding.currency ? "Unrealized" : `Unrealized in ${display}`}
          value={priced && shares > 0 && unrealizedDisplay != null ? formatSignedMoney(unrealizedDisplay, display) : "—"}
          tone={unrealizedDisplay ?? undefined}
          hint={
            display !== holding.currency && priced && shares > 0
              ? `${formatSignedMoney(unrealized, holding.currency)} in ${holding.currency}`
              : undefined
          }
        />
        <Metric
          label={display === holding.currency ? "Realized" : `Realized in ${display}`}
          value={formatSignedMoney(realizedDisplay, display)}
          tone={realizedDisplay}
          hint={
            display !== holding.currency && realized !== 0
              ? `${formatSignedMoney(realized, holding.currency)} in ${holding.currency}`
              : undefined
          }
        />
      </div>
      <p className="mt-2 text-sm text-muted">
        {holding.priceAsOf ? `Close as of ${formatDate(holding.priceAsOf)}` : "No market close yet"}
      </p>
      {staleNote && <p className="mt-1 text-sm text-loss">{staleNote}</p>}

      <div className="mt-8 flex items-baseline justify-between">
        <h3 className="font-display text-2xl">Open slots</h3>
        <Button variant="ghost" className="px-2" onClick={() => ui.open({ name: "buy", holdingId: holding.id })}>
          Add slot
        </Button>
      </div>
      <SlotList
        lots={openLots}
        currency={holding.currency}
        display={display}
        fx={fx}
        price={shown.lastClose}
        sales={shekel.sales}
        onSell={(lotId) => ui.open({ name: "sell", lotId })}
        onEdit={(lotId) => ui.open({ name: "lot", lotId })}
        onRemove={(lotId) => {
          if (window.confirm("Remove this slot and its sales?")) removeLot(lotId);
        }}
        onRemoveSale={(saleId) => removeSale(saleId)}
      />
      {!openLots.length && <p className="py-4 text-sm text-muted">No open shares.</p>}

      {closedLots.length > 0 && (
        <div className="mt-8">
          <button
            type="button"
            className="flex h-11 items-center font-display text-2xl"
            aria-expanded={showClosed}
            onClick={() => setShowClosed((value) => !value)}
          >
            {showClosed ? "Hide" : "Show"} {closedLots.length} closed slots
          </button>
          {showClosed && (
            <SlotList
              lots={closedLots}
              currency={holding.currency}
              display={display}
              fx={fx}
              price={shown.lastClose}
              sales={shekel.sales}
              onEdit={(lotId) => ui.open({ name: "lot", lotId })}
              onRemove={(lotId) => {
                if (window.confirm("Remove this closed slot?")) removeLot(lotId);
              }}
              onRemoveSale={(saleId) => removeSale(saleId)}
            />
          )}
        </div>
      )}

      <div className="mt-8 flex items-baseline justify-between gap-3">
        <h3 className="font-display text-2xl">Dividends</h3>
        <Button variant="ghost" className="px-2" onClick={() => ui.open({ name: "dividend", holdingId: holding.id })}>
          Add
        </Button>
      </div>
      <ul className="mt-2 divide-y divide-line border-y border-line">
        {dividends
          .slice()
          .sort((a, b) => (a.exDate < b.exDate ? 1 : -1))
          .map((dividend) => {
            const gross = dividend.perShare * dividend.shares;
            const net = gross - dividend.tax;
            return (
              <li key={dividend.id} className="flex items-baseline justify-between gap-3 py-3 text-sm">
                <span>
                  <span className="block text-ink">{formatDate(dividend.exDate)}</span>
                  <span className="text-muted">
                    {formatShares(dividend.shares)} × {formatPrice(dividend.perShare, dividend.currency)}
                    {dividend.source === "yahoo" ? " · market" : ""}
                  </span>
                  {dividend.tax > 0 && (
                    <span className="block text-muted">
                      Tax withheld {formatMoney(dividend.tax, dividend.currency, 2)} · Net received {formatMoney(net, dividend.currency, 2)}
                    </span>
                  )}
                </span>
                <span className="text-right">
                  <span className="block tabular-nums">{formatMoney(gross, dividend.currency, 2)}</span>
                  <span className="flex justify-end gap-4">
                    <button
                      type="button"
                      className="py-2 text-primary"
                      onClick={() => ui.open({ name: "dividend", holdingId: holding.id, dividendId: dividend.id })}
                    >
                      Edit
                    </button>
                    <button type="button" className="py-2 text-loss" onClick={() => removeDividend(dividend.id)}>
                      Remove
                    </button>
                  </span>
                </span>
              </li>
            );
          })}
        {!dividends.length && <li className="py-4 text-sm text-muted">No dividends yet.</li>}
      </ul>

      <Button
        variant="danger"
        className="mt-8"
        onClick={() => {
          if (window.confirm(`Delete ${holding.symbol} and every slot, sale, and dividend on it?`)) {
            removeHolding(holding.id);
            window.history.back();
          }
        }}
      >
        Delete holding
      </Button>
    </div>
  );
}

function Metric({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: number }) {
  return (
    <div className="bg-surface p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className={cn("mt-1 text-base font-medium tabular-nums", toneClass(tone))}>{value}</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

function toneClass(value?: number | null) {
  if (value == null || value === 0) return "text-ink";
  return value > 0 ? "text-gain" : "text-loss";
}

function SlotList({
  lots,
  currency,
  display,
  fx,
  price,
  sales,
  onSell,
  onEdit,
  onRemove,
  onRemoveSale,
}: {
  lots: ReturnType<typeof useBook.getState>["lots"];
  currency: Currency;
  display: Currency;
  fx: FxTable;
  price: number | null;
  sales: ReturnType<typeof useBook.getState>["sales"];
  onSell?: (lotId: string) => void;
  onEdit: (lotId: string) => void;
  onRemove: (lotId: string) => void;
  onRemoveSale: (saleId: string) => void;
}) {
  return (
    <ul className="mt-2 flex flex-col gap-3">
      {lots.map((lot) => {
        const open = openShares(lot, sales);
        const gain = lotUnrealized(lot, sales, price);
        const gainDisplay =
          open > 1e-8
            ? lotUnrealizedEconomic(lot, sales, price, currency, display, fx)
            : lotRealizedEconomic(lot, sales, currency, display, fx);
        const shown = display === currency ? gain : gainDisplay;
        const shownCurrency = display === currency ? currency : display;
        const isOpen = open > 1e-8;
        const cost = isOpen ? lotOpenCost(lot, sales) : lotBaseCost(lot);
        const costDisplay = convertAmount(cost, currency, display, lot.acquiredOn, fx);
        const pct =
          display === currency
            ? lot.costPerShare > 0 && price != null
              ? price / lot.costPerShare - 1
              : null
            : costDisplay > 0 && gainDisplay != null
              ? gainDisplay / costDisplay
              : null;
        const caption =
          display === currency || open <= 1e-8 ? null : rateCaption(currency, display, lot.acquiredOn, "spot", fx);
        const mine = sales.filter((sale) => sale.lotId === lot.id);
        return (
          <li key={lot.id} className="border-l-2 border-primary pl-3">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <p className="text-sm font-medium">{formatDate(lot.acquiredOn)}</p>
                <p className="text-sm text-muted">
                  {formatShares(open)} of {formatShares(lot.shares)} · {formatPrice(lot.costPerShare, currency)} per share
                </p>
                <p className="mt-1 text-sm tabular-nums text-ink">
                  {isOpen && open < lot.shares ? "Remaining purchase cost" : "Purchase cost"}: {formatMoney(cost, currency, 2)}
                  {display !== currency && (
                    <span className="block text-xs text-muted">
                      {formatMoney(costDisplay, display, 2)}
                    </span>
                  )}
                </p>
              </div>
              <div className="text-right text-sm tabular-nums">
                {open > 1e-8 ? (
                  <span className={toneClass(shown)}>
                    {shown == null ? "No close" : `${formatSignedMoney(shown, shownCurrency)} ${formatPct(pct)}`}
                  </span>
                ) : (
                  <span className={toneClass(gainDisplay)}>
                    Realized {formatSignedMoney(gainDisplay ?? 0, display)}
                  </span>
                )}
                {display !== currency && gain != null && open > 1e-8 && (
                  <span className="block text-xs text-muted">{formatSignedMoney(gain, currency)} in {currency}</span>
                )}
                {display !== currency && open <= 1e-8 && (
                  <span className="block text-xs text-muted">
                    {formatSignedMoney(lotRealizedEconomic(lot, sales, currency, currency, fx), currency)} in {currency}
                  </span>
                )}
              </div>
            </div>
            {caption && <p className="mt-1 text-xs text-muted">{caption}</p>}
            {mine.map((sale) => (
              <p key={sale.id} className="mt-1 flex items-center justify-between text-sm text-muted">
                <span>
                  Sold {formatShares(sale.shares)} on {formatDate(sale.soldOn)} at {formatPrice(sale.pricePerShare, currency)}
                </span>
                <button type="button" className="text-loss" onClick={() => onRemoveSale(sale.id)}>
                  Undo
                </button>
              </p>
            ))}
            <div className="mt-2 flex gap-2">
              {onSell && open > 1e-8 && (
                <Button variant="surface" onClick={() => onSell(lot.id)}>
                  Sell
                </Button>
              )}
              <Button variant="ghost" onClick={() => onEdit(lot.id)}>
                Edit
              </Button>
              <Button variant="danger" onClick={() => onRemove(lot.id)}>
                Remove
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
