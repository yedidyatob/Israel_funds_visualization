import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { formatMoney, formatPct, formatSignedMoney, formatShares, todayISO } from "@/lib/format";
import { holdingStats } from "@/lib/portfolio/calc";
import { stalePriceNote } from "@/lib/portfolio/stale";
import { useBook } from "@/lib/portfolio/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/holdings/")({
  component: HoldingsPage,
});

type Filter = "open" | "closed" | "all";

function HoldingsPage() {
  const book = useBook();
  const [filter, setFilter] = useState<Filter>("open");
  const [query, setQuery] = useState("");
  const rows = useMemo(() => {
    return book.holdings
      .map((holding) => holdingStats(book, holding.id))
      .filter((row): row is NonNullable<typeof row> => Boolean(row))
      .filter((row) => {
        const text = `${row.holding.symbol} ${row.holding.name}`.toLowerCase();
        if (query && !text.includes(query.toLowerCase())) return false;
        if (filter === "open") return row.shares > 1e-8;
        if (filter === "closed") return row.shares <= 1e-8;
        return true;
      })
      .sort((a, b) => (b.valueDisplay ?? b.realizedDisplay) - (a.valueDisplay ?? a.realizedDisplay));
  }, [book, filter, query]);

  return (
    <div>
      <h2 className="font-display text-3xl">Holdings</h2>
      <p className="mt-1 text-sm text-muted">Every buy is a slot. Selling part of one leaves the rest open.</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {(["open", "closed", "all"] as Filter[]).map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={filter === item}
            onClick={() => setFilter(item)}
            className={cn(
              "h-11 rounded-md px-4 text-sm capitalize",
              filter === item ? "bg-primary text-primary-fg" : "border border-line bg-surface text-ink",
            )}
          >
            {item}
          </button>
        ))}
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search symbol or name"
          className="h-11 min-w-0 flex-1 rounded-md border border-line bg-surface px-3 text-base text-ink outline-none focus:border-primary"
        />
      </div>
      <ul className="mt-4 divide-y divide-line border-y border-line">
        {rows.map((row) => {
          const open = row.shares > 1e-8;
          const native = open ? row.unrealized : row.realized;
          const pct = open && row.costDisplay > 0 && row.unrealizedDisplay != null ? row.unrealizedDisplay / row.costDisplay : null;
          const display = book.settings.displayCurrency;
          const showNative = row.holding.currency !== display && native != null;
          return (
            <li key={row.holding.id}>
              <Link to="/holdings/$holdingId" params={{ holdingId: row.holding.id }} className="block py-3">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{row.holding.symbol}</span>
                  <span className="tabular-nums">
                    {open && row.valueDisplay != null ? formatMoney(row.valueDisplay, display) : open ? "—" : "Closed"}
                  </span>
                </span>
                <span className="mt-1 flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate text-muted" dir="auto">
                    {row.holding.name || row.holding.symbol}
                  </span>
                  <span className={cn("shrink-0 text-right tabular-nums", open ? tone(row.unrealizedDisplay) : tone(row.realizedDisplay))}>
                    {open
                      ? row.unrealizedDisplay == null
                        ? "No close"
                        : `${formatSignedMoney(row.unrealizedDisplay, display)} ${formatPct(pct)}`
                      : `Realized ${formatSignedMoney(row.realizedDisplay, display)}`}
                    {showNative && (
                      <span className="block text-xs text-muted">
                        {formatSignedMoney(native ?? 0, row.holding.currency)} in {row.holding.currency}
                      </span>
                    )}
                  </span>
                </span>
                <span className="mt-1 block text-sm text-muted">
                  {formatShares(row.shares)} open
                  {row.holding.lastClose != null
                    ? ` · close ${formatMoney(row.holding.lastClose, row.holding.currency, 2)}`
                    : ""}
                  {row.holding.priceAsOf ? ` · ${row.holding.priceAsOf}` : ""}
                </span>
                {!open && row.baseCostDisplay > 0 && (
                  <span className="mt-1 block text-sm tabular-nums text-muted">
                    Purchase cost: {formatMoney(row.baseCostDisplay, display, 2)}
                  </span>
                )}
                {open && stalePriceNote(row.holding, book.failedQuotes, todayISO()) && (
                  <span className="mt-1 block text-sm text-loss">
                    {stalePriceNote(row.holding, book.failedQuotes, todayISO())}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
        {!rows.length && <li className="py-8 text-sm text-muted">Nothing matches.</li>}
      </ul>
    </div>
  );
}

function tone(value: number | null) {
  if (value == null || value === 0) return "text-muted";
  return value > 0 ? "text-gain" : "text-loss";
}
