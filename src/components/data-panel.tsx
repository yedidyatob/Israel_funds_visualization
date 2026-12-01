import { useState } from "react";
import { Button, Field, TextInput } from "@/components/ui";
import { useBook } from "@/lib/portfolio/store";
import {
  bookSnapshot,
  downloadText,
  fromJson,
  parseDonatelloFile,
  toDonatelloCsv,
  type ImportedSecurities,
} from "@/lib/portfolio/transfer";

export function DataPanel() {
  const settings = useBook((state) => state.settings);
  const updateSettings = useBook((state) => state.updateSettings);
  const replaceSecurities = useBook((state) => state.replaceSecurities);
  const mergeSecurities = useBook((state) => state.mergeSecurities);
  const replaceBook = useBook((state) => state.replaceBook);
  const resetBook = useBook((state) => state.resetBook);
  const setNotice = useBook((state) => state.setNotice);
  const [pending, setPending] = useState<ImportedSecurities | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onFile(file: File | undefined, kind: "donatello" | "json") {
    if (!file) return;
    setError(null);
    try {
      if (kind === "json") {
        replaceBook(fromJson(await file.text()));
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

  return (
    <section className="mt-10 border-t border-line pt-6">
      <h2 className="font-display text-2xl">Rates and backup</h2>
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
        <a
          href="/cheshbon-backup.json"
          download="cheshbon-backup.json"
          className="inline-flex h-11 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-fg"
        >
          Download prepared backup
        </a>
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
      {error && <p className="mt-3 text-sm text-loss">{error}</p>}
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
    </section>
  );
}
