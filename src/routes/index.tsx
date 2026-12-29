import { createFileRoute, Link } from "@tanstack/react-router";
import { DataPanel } from "@/components/data-panel";
import { formatMoney, formatPct, formatSignedMoney, todayISO } from "@/lib/format";
import { holdingStats, summarize } from "@/lib/portfolio/calc";
import { foreignGainsUseSpot, fxFromSettings } from "@/lib/portfolio/fx";
import { stalePriceNote } from "@/lib/portfolio/stale";
import { useBook } from "@/lib/portfolio/store";
import type { Currency } from "@/lib/portfolio/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  component: Overview,
});

const sleeveClass: Record<string, string> = {
  equity: "bg-primary",
  bond: "bg-ink",
  fund: "bg-muted",
  cash: "bg-primary/70",
  deposits: "bg-ink/40",
  pension: "bg-primary/40",
  hishtalmut: "bg-muted",
};

function Overview() {
  const book = useBook();
  const summary = summarize(book);
  const open = book.holdings
    .map((holding) => holdingStats(book, holding.id))
    .filter((row): row is NonNullable<typeof row> => Boolean(row && row.shares > 1e-8))
    .sort((a, b) => (b.valueDisplay ?? 0) - (a.valueDisplay ?? 0));

  const empty = book.holdings.length === 0 && book.deposits.length === 0 && book.benefits.length === 0;
  const fxMissing =
    book.holdings.length > 0 &&
    foreignGainsUseSpot(
      book.holdings.map((holding) => holding.currency),
      summary.display,
      fxFromSettings(book.settings),
    );

  const staleHoldings = open.filter((row) => stalePriceNote(row.holding, book.failedQuotes, todayISO()));

  if (empty) {
    return (
      <div>
        <DataPanel onboarding />
        <p className="mt-4 text-sm text-muted">Net worth, gains and dividends appear here once the portfolio has data.</p>
      </div>
    );
  }

  return (
    <div>
      {fxMissing && (
        <p className="mb-4 rounded-md border border-line bg-surface p-3 text-sm text-loss">
          Historical exchange rates are missing, so foreign gains use today's rate. Refresh prices to retry.
        </p>
      )}
      {staleHoldings.length > 0 && (
        <p className="mb-4 rounded-md border border-line bg-surface p-3 text-sm text-loss">
          Check the close dates for:{" "}
          {staleHoldings.map((row) => row.holding.symbol).join(", ")}. Values use the last close we have. Refresh prices to retry.
        </p>
      )}
      <p className="text-sm text-muted">Net worth</p>
      <p className="font-display text-5xl leading-none tabular-nums text-ink">
        {formatMoney(summary.netWorth, summary.display)}
      </p>
      <p className="mt-4 text-sm text-muted">Liquid</p>
      <p className="font-display text-3xl leading-none tabular-nums text-ink">
        {formatMoney(summary.liquid, summary.display)}
      </p>
      <p className="mt-2 text-sm text-muted">
        {summary.openLines} open holdings
        {summary.missingPrices ? ` · ${summary.missingPrices} without a close` : ""}
      </p>

      {summary.sleeves.length > 0 && (
        <section className="mt-6">
          <div className="flex h-2 overflow-hidden rounded-full bg-surface-2">
            {summary.sleeves.map((sleeve) => (
              <div
                key={sleeve.id}
                className={sleeveClass[sleeve.id] ?? "bg-primary"}
                style={{ width: `${summary.netWorth ? (sleeve.value / summary.netWorth) * 100 : 0}%` }}
              />
            ))}
          </div>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {summary.sleeves.map((sleeve) => (
              <li key={sleeve.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                <span className="text-ink">{sleeve.label}</span>
                <span className="tabular-nums text-muted">
                  {formatMoney(sleeve.value, summary.display)}
                  <span className="ml-2">
                    {summary.netWorth ? `${Math.round((sleeve.value / summary.netWorth) * 100)}%` : ""}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4">
        <Stat label="Unrealized" value={summary.unrealized} currency={summary.display} />
        <Stat
          label="Realized gains"
          value={summary.realized}
          currency={summary.display}
          note={`Sales ${formatSignedMoney(summary.realizedSales, summary.display)} · Deposits ${formatSignedMoney(summary.realizedDeposits, summary.display)}`}
        />
        <Stat label="Dividends, 12m" value={summary.dividends12m} currency={summary.display} plain />
        <Stat label="Deposit gain" value={summary.depositInterest} currency={summary.display} plain />
      </section>

      <section className="mt-8">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="font-display text-2xl">Open holdings</h2>
          <Link to="/holdings" className="text-sm text-primary">
            All holdings
          </Link>
        </div>
        <ul className="divide-y divide-line border-y border-line">
          {open.map((row) => {
            const gain = row.unrealizedDisplay;
            const pct = row.costDisplay > 0 && gain != null ? gain / row.costDisplay : null;
            const showNative = row.holding.currency !== summary.display && row.unrealized != null;
            return (
              <li key={row.holding.id}>
                <Link
                  to="/holdings/$holdingId"
                  params={{ holdingId: row.holding.id }}
                  className="flex items-baseline justify-between gap-3 py-3"
                >
                  <span className="min-w-0">
                    <span className="block font-medium text-ink">{row.holding.symbol}</span>
                    {row.holding.name && row.holding.name !== row.holding.symbol && (
                      <span className="block truncate text-sm text-muted" dir="auto">
                        {row.holding.name}
                      </span>
                    )}
                  </span>
                  <span className="text-right">
                    <span className="block tabular-nums text-ink">
                      {row.valueDisplay == null ? "—" : formatMoney(row.valueDisplay, summary.display)}
                    </span>
                    <span className="block text-xs tabular-nums text-muted">
                      Purchase cost: {formatMoney(row.costDisplay, summary.display, 2)}
                    </span>
                    <span
                      className={cn(
                        "block text-sm tabular-nums",
                        (gain ?? 0) > 0 ? "text-gain" : (gain ?? 0) < 0 ? "text-loss" : "text-muted",
                      )}
                    >
                      {gain == null ? "No close" : `${formatSignedMoney(gain, summary.display)} ${formatPct(pct)}`}
                    </span>
                    {stalePriceNote(row.holding, book.failedQuotes, todayISO()) && (
                      <span className="block text-xs text-loss">
                        {stalePriceNote(row.holding, book.failedQuotes, todayISO())}
                      </span>
                    )}
                    {showNative && (
                      <span className="block text-xs tabular-nums text-muted">
                        {formatSignedMoney(row.unrealized ?? 0, row.holding.currency)} in {row.holding.currency}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      <DataPanel />
    </div>
  );
}

function Stat({
  label,
  value,
  currency,
  plain,
  note,
}: {
  note?: string;
  label: string;
  value: number;
  currency: Currency;
  plain?: boolean;
}) {
  const tone = plain ? "text-ink" : value > 0 ? "text-gain" : value < 0 ? "text-loss" : "text-ink";
  return (
    <div className="bg-surface p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className={cn("mt-1 text-sm font-medium tabular-nums sm:text-base", tone)}>
        {plain ? formatMoney(value, currency) : formatSignedMoney(value, currency)}
      </p>
      {note && <p className="mt-1 text-xs tabular-nums text-muted">{note}</p>}
    </div>
  );
}
