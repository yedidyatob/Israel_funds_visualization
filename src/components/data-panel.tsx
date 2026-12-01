import { useState } from "react";
import { useUi } from "@/components/shell";
import { Button, Field, TextInput } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { foreignGainsUseSpot, fxFromSettings } from "@/lib/portfolio/fx";
import { useBook } from "@/lib/portfolio/store";
import type { BookData } from "@/lib/portfolio/types";
import {
  bookSnapshot,
  downloadText,
  fromJson,
  parseDonatelloFile,
  toDonatelloCsv,
  type ImportedSecurities,
} from "@/lib/portfolio/transfer";

export function DataPanel({ onboarding = false }: { onboarding?: boolean }) {
  const ui = useUi();
  const book = useBook();
  const settings = useBook((state) => state.settings);
  const updateSettings = useBook((state) => state.updateSettings);
  const replaceSecurities = useBook((state) => state.replaceSecurities);
  const mergeSecurities = useBook((state) => state.mergeSecurities);
  const replaceBook = useBook((state) => state.replaceBook);
  const resetBook = useBook((state) => state.resetBook);
  const setNotice = useBook((state) => state.setNotice);
  const [pending, setPending] = useState<ImportedSecurities | null>(null);
  const [pendingBook, setPendingBook] = useState<BookData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fx = fxFromSettings(settings);
  const fxUsed = book.holdings.map((holding) => holding.currency);
  const fxMissing = book.holdings.length > 0 && foreignGainsUseSpot(fxUsed, settings.displayCurrency, fx);

  async function onFile(file: File | undefined, kind: "donatello" | "json") {
    if (!file) return;
    setError(null);
    try {
      if (kind === "json") {
        setPendingBook(fromJson(await file.text()));
        return;
      }
      setPending(await parseDonatelloFile(file));
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message.includes("dynamically imported module")
            ? "The spreadsheet file didn't load. Reload the page, then import again."
            : reason.message
          : "Couldn't read that file.",
      );
    }
  }

  const preview = (
    <>
      {error && <p className="mt-3 text-sm text-loss">{error}</p>}
      {pendingBook && (
        <div className="mt-4 rounded-lg border border-line bg-surface p-4">
          <p className="text-sm text-ink">
            Restore {pendingBook.holdings.length} lines, {pendingBook.lots.length} slots, {pendingBook.deposits.length} deposits and{" "}
            {pendingBook.dividends.length} dividends from this backup? It replaces everything now in this browser (
            {book.holdings.length} lines, {book.lots.length} slots, {book.deposits.length} deposits,{" "}
            {book.dividends.length} dividends). This can't be undone, so export a backup first if you want to keep the current book.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              onClick={() => {
                replaceBook(pendingBook);
                setPendingBook(null);
                setNotice("Backup restored.");
              }}
            >
              Replace my book
            </Button>
            <Button
              variant="surface"
              onClick={() =>
                downloadText("cheshbon-backup.json", JSON.stringify(bookSnapshot(useBook.getState()), null, 2), "application/json")
              }
            >
              Export current first
            </Button>
            <Button variant="ghost" onClick={() => setPendingBook(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {pending && (
        <div className="mt-4 rounded-lg border border-line bg-surface p-4">
          <p className="text-sm text-ink">
            {pending.holdings.length} lines, {pending.lots.length} slots
            {pending.bookName ? ` from “${pending.bookName}”` : ""}. Replacing clears securities and dividends. Deposits and pensions stay.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              onClick={() => {
                replaceSecurities(pending);
                setPending(null);
                setNotice("Donatello file replaced the securities.");
              }}
            >
              Replace securities
            </Button>
            <Button
              variant="surface"
              onClick={() => {
                mergeSecurities(pending);
                setPending(null);
                setNotice("Slots added to the book.");
              }}
            >
              Add to book
            </Button>
            <Button variant="ghost" onClick={() => setPending(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </>
  );

  if (onboarding) {
    return (
      <section className="rounded-lg border border-line bg-surface p-5">
        <h2 className="font-display text-2xl">Start your book</h2>
        <p className="mt-2 text-sm text-muted">
          Everything stays in this browser. Bring your history from Donatello, or add your first holding by hand.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <label className="inline-flex h-11 cursor-pointer items-center rounded-md border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-2">
            Import Donatello file
            <input
              className="sr-only"
              type="file"
              accept=".xlsx,.xls,.csv,.tsv"
              onChange={(event) => {
                void onFile(event.target.files?.[0], "donatello");
                event.target.value = "";
              }}
            />
          </label>
          <Button variant="surface" onClick={() => ui.open({ name: "buy" })}>
            Add your first holding
          </Button>
          <label className="inline-flex h-11 cursor-pointer items-center rounded-md border border-line bg-surface px-4 text-sm font-medium">
            Restore backup
            <input
              className="sr-only"
              type="file"
              accept="application/json,.json"
              onChange={(event) => {
                void onFile(event.target.files?.[0], "json");
                event.target.value = "";
              }}
            />
          </label>
        </div>
        {preview}
      </section>
    );
  }

  return (
    <section className="mt-10 border-t border-line pt-6" id="backup">
      <h2 className="font-display text-2xl">Rates and backup</h2>
      <p className={fxMissing ? "mt-2 text-sm text-loss" : "mt-2 text-sm text-muted"}>
        {fxMissing
          ? "Historical exchange rates are missing, so foreign gains use today's rate instead of the rate on each purchase date. Refresh prices to retry."
          : settings.fxAsOf
            ? `Exchange rates as of ${formatDate(settings.fxAsOf)}. Gains use the rate on each purchase date.`
            : "Exchange rates not loaded yet. Refresh prices to load them."}
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <dt className="text-xs text-muted">Prime</dt>
          <dd className="text-lg tabular-nums">{settings.primeRate.toFixed(2)}%</dd>
          <dd className="text-xs text-muted">Bank of Israel {(settings.primeRate - 1.5).toFixed(2)}% + 1.5</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Dollar</dt>
          <dd className="text-lg tabular-nums">{settings.usdIls.toFixed(4)}</dd>
          <dd className="text-xs text-muted">shekels, representative rate</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Euro</dt>
          <dd className="text-lg tabular-nums">{settings.eurIls.toFixed(4)}</dd>
          <dd className="text-xs text-muted">shekels, representative rate</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Pound</dt>
          <dd className="text-lg tabular-nums">{settings.gbpIls.toFixed(4)}</dd>
          <dd className="text-xs text-muted">shekels, representative rate</dd>
        </div>
      </dl>
      <Field label="Book name">
        <TextInput
          className="mt-3"
          value={settings.bookName}
          onChange={(event) => updateSettings({ bookName: event.target.value })}
        />
      </Field>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          variant="surface"
          onClick={() => {
            const book = bookSnapshot(useBook.getState());
            downloadText("cheshbon-backup.json", JSON.stringify(book, null, 2), "application/json");
          }}
        >
          Export backup
        </Button>
        <Button
          variant="surface"
          onClick={() => downloadText("cheshbon-donatello.csv", toDonatelloCsv(bookSnapshot(useBook.getState())), "text/csv")}
        >
          Export CSV
        </Button>
        <label className="inline-flex h-11 cursor-pointer items-center rounded-md border border-line bg-surface px-4 text-sm font-medium">
          Import Donatello
          <input
            className="sr-only"
            type="file"
            accept=".xlsx,.xls,.csv,.tsv"
            onChange={(event) => {
              void onFile(event.target.files?.[0], "donatello");
              event.target.value = "";
            }}
          />
        </label>
        <label className="inline-flex h-11 cursor-pointer items-center rounded-md border border-line bg-surface px-4 text-sm font-medium">
          Restore backup
          <input
            className="sr-only"
            type="file"
            accept="application/json,.json"
            onChange={(event) => {
              void onFile(event.target.files?.[0], "json");
              event.target.value = "";
            }}
          />
        </label>
        <Button
          variant="danger"
          onClick={() => {
            if (window.confirm("Clear the whole book on this browser? Holdings, deposits, and pensions will be removed.")) {
              resetBook();
            }
          }}
        >
          Reset
        </Button>
      </div>
      {preview}
    </section>
  );
}
