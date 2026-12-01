import { useEffect, useState } from "react";
import { Button, Field, SelectInput, Sheet, TextInput } from "@/components/ui";
import { formatPrice, formatShares, parseNum, roundQuote, todayISO } from "@/lib/format";
import { isIsraeliEtf, shekelQuote } from "@/lib/portfolio/agorot";
import { eligibleShares, openShares } from "@/lib/portfolio/calc";
import { useBook } from "@/lib/portfolio/store";
import { inferListing } from "@/lib/portfolio/transfer";
import { refreshNewHolding } from "@/components/use-refresh";
import type { Currency, Holding } from "@/lib/portfolio/types";

const currencies: Currency[] = ["ILS", "USD", "EUR", "GBP"];

export function BuyDialog({
  open,
  holdingId,
  onClose,
}: {
  open: boolean;
  holdingId?: string;
  onClose: () => void;
}) {
  const holdings = useBook((state) => state.holdings);
  const buyNew = useBook((state) => state.buyNew);
  const addLot = useBook((state) => state.addLot);
  const [existing, setExisting] = useState(holdingId ?? "");
  const [symbol, setSymbol] = useState("");
  const [currency, setCurrency] = useState<Currency>("USD");
  const [quoteSymbol, setQuoteSymbol] = useState("");
  const [acquiredOn, setAcquiredOn] = useState(todayISO());
  const [shares, setShares] = useState("");
  const [cost, setCost] = useState("");
  const [fee, setFee] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setExisting(holdingId ?? "");
    setSymbol("");
    setCurrency("USD");
    setQuoteSymbol("");
    setAcquiredOn(todayISO());
    setShares("");
    setCost("");
    setFee("");
    setError(null);
  }, [open, holdingId]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const shareCount = parseNum(shares);
    const costPerShare = parseNum(cost);
    const feeValue = parseNum(fee) ?? 0;
    if (shareCount == null || shareCount <= 0 || costPerShare == null || costPerShare < 0) {
      setError("Enter the shares and the price you paid.");
      return;
    }
    const lot = {
      id: crypto.randomUUID(),
      holdingId: existing,
      acquiredOn,
      shares: shareCount,
      costPerShare,
      fee: feeValue,
    };
    if (existing) {
      const result = addLot(lot);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onClose();
      return;
    }
    const cleanSymbol = symbol.trim();
    if (!cleanSymbol) {
      setError("A symbol is required for a new line.");
      return;
    }
    const listing = inferListing(cleanSymbol, currency);
    const holding: Holding = {
      id: crypto.randomUUID(),
      symbol: cleanSymbol,
      name: "",
      exchange: listing.exchange,
      currency: listing.currency,
      assetClass: listing.assetClass,
      quoteSymbol: quoteSymbol.trim(),
      lastClose: costPerShare,
      priorClose: null,
      priceAsOf: acquiredOn,
      priceSource: "manual",
    };
    buyNew(holding, { ...lot, holdingId: holding.id });
    refreshNewHolding(holding);
    onClose();
  }

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()} title="Buy a slot" description="Each purchase stays its own slot, with its own cost.">
      <form className="flex flex-col gap-3" onSubmit={submit}>
        <Field label="Line">
          <SelectInput value={existing} onChange={(event) => setExisting(event.target.value)}>
            <option value="">New line</option>
            {holdings.map((holding) => (
              <option key={holding.id} value={holding.id}>
                {holding.symbol}
                {holding.name && holding.name !== holding.symbol ? ` · ${holding.name}` : ""}
              </option>
            ))}
          </SelectInput>
        </Field>
        {!existing && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Symbol">
                <TextInput
                  value={symbol}
                  onChange={(event) => {
                    const next = event.target.value;
                    const wasNumber = /^\d{4,}$/.test(symbol.trim());
                    const isNumber = /^\d{4,}$/.test(next.trim());
                    setSymbol(next);
                    if (isNumber) setCurrency("ILS");
                    else if (wasNumber) setCurrency("USD");
                  }}
                  placeholder="VT or 1234567"
                  autoCapitalize="characters"
                />
              </Field>
              <Field label="Quote symbol">
                <TextInput value={quoteSymbol} onChange={(event) => setQuoteSymbol(event.target.value)} placeholder="Optional, e.g. LUMI.TA" />
              </Field>
            </div>
            {!/^\d{4,}$/.test(symbol.trim()) && (
              <Field label="Currency">
                <SelectInput value={currency} onChange={(event) => setCurrency(event.target.value as Currency)}>
                  {currencies.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </SelectInput>
              </Field>
            )}
          </>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Trade date">
            <TextInput type="date" value={acquiredOn} onChange={(event) => setAcquiredOn(event.target.value)} required />
          </Field>
          <Field label="Shares">
            <TextInput inputMode="decimal" value={shares} onChange={(event) => setShares(event.target.value)} required />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Price per share">
            <TextInput inputMode="decimal" value={cost} onChange={(event) => setCost(event.target.value)} required />
          </Field>
          <Field label="Fee">
            <TextInput inputMode="decimal" value={fee} onChange={(event) => setFee(event.target.value)} placeholder="0" />
          </Field>
        </div>
        {error && <p className="text-sm text-loss">{error}</p>}
        <Button type="submit">Add slot</Button>
      </form>
    </Sheet>
  );
}

export function SellDialog({ open, lotId, onClose }: { open: boolean; lotId?: string; onClose: () => void }) {
  const lot = useBook((state) => state.lots.find((row) => row.id === lotId));
  const holding = useBook((state) => state.holdings.find((row) => row.id === lot?.holdingId));
  const sales = useBook((state) => state.sales);
  const sellLot = useBook((state) => state.sellLot);
  const openAmount = lot ? openShares(lot, sales) : 0;
  const [shares, setShares] = useState("");
  const [price, setPrice] = useState("");
  const [soldOn, setSoldOn] = useState(todayISO());
  const [fee, setFee] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !lot || !holding) return;
    setShares(String(openAmount));
    setPrice(holding.lastClose != null ? String(roundQuote(isIsraeliEtf(holding) ? shekelQuote(holding.lastClose) : holding.lastClose)) : "");
    setSoldOn(todayISO());
    setFee("");
    setError(null);
  }, [open, lot, holding, openAmount]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!lot) return;
    const shareCount = parseNum(shares);
    const sellPrice = parseNum(price);
    if (shareCount == null || sellPrice == null) {
      setError("Enter shares and a price.");
      return;
    }
    const result = sellLot({
      lotId: lot.id,
      shares: shareCount,
      pricePerShare: sellPrice,
      soldOn,
      fee: parseNum(fee) ?? 0,
    });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onClose();
  }

  return (
    <Sheet
      open={open && Boolean(lot)}
      onOpenChange={(next) => !next && onClose()}
      title="Sell from this slot"
      description={holding ? `${formatShares(openAmount)} shares still open in ${holding.symbol}.` : "Sell shares"}
    >
      {lot && holding && (
        <form className="flex flex-col gap-3" onSubmit={submit}>
          <div className="flex gap-2">
            {[0.25, 0.5, 1].map((part) => (
              <Button
                key={part}
                variant="surface"
                className="flex-1 px-2"
                onClick={() => setShares(String(Math.round(openAmount * part * 1e8) / 1e8))}
              >
                {part === 1 ? "All" : `${part * 100}%`}
              </Button>
            ))}
          </div>
          <Field label="Shares to sell">
            <TextInput inputMode="decimal" value={shares} onChange={(event) => setShares(event.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Sell price">
              <TextInput inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} />
            </Field>
            <Field label="Date">
              <TextInput type="date" value={soldOn} onChange={(event) => setSoldOn(event.target.value)} />
            </Field>
          </div>
          <Field label="Fee">
            <TextInput inputMode="decimal" value={fee} onChange={(event) => setFee(event.target.value)} placeholder="0" />
          </Field>
          <p className="text-sm text-muted">
            Cost was {formatPrice(isIsraeliEtf(holding) ? shekelQuote(lot.costPerShare) : lot.costPerShare, holding.currency)}. The gain lands in realized, not in the open book.
          </p>
          {error && <p className="text-sm text-loss">{error}</p>}
          <Button type="submit">Record sale</Button>
        </form>
      )}
    </Sheet>
  );
}

export function LotDialog({ open, lotId, onClose }: { open: boolean; lotId?: string; onClose: () => void }) {
  const lot = useBook((state) => state.lots.find((row) => row.id === lotId));
  const holding = useBook((state) => state.holdings.find((row) => row.id === lot?.holdingId));
  const updateLot = useBook((state) => state.updateLot);
  const [acquiredOn, setAcquiredOn] = useState("");
  const [shares, setShares] = useState("");
  const [cost, setCost] = useState("");
  const [fee, setFee] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !lot || !holding) return;
    setAcquiredOn(lot.acquiredOn);
    setShares(String(lot.shares));
    setCost(String(isIsraeliEtf(holding) ? shekelQuote(lot.costPerShare) : lot.costPerShare));
    setFee(lot.fee ? String(lot.fee) : "");
    setError(null);
  }, [open, lot, holding]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!lot) return;
    const shareCount = parseNum(shares);
    const costPerShare = parseNum(cost);
    if (shareCount == null || costPerShare == null) {
      setError("Enter shares and cost.");
      return;
    }
    const result = updateLot(lot.id, {
      acquiredOn,
      shares: shareCount,
      costPerShare,
      fee: parseNum(fee) ?? 0,
    });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onClose();
  }

  return (
    <Sheet open={open && Boolean(lot)} onOpenChange={(next) => !next && onClose()} title="Edit slot" description="Correct the original purchase. Shares can't drop below what you've already sold.">
      <form className="flex flex-col gap-3" onSubmit={submit}>
        <Field label="Trade date">
          <TextInput type="date" value={acquiredOn} onChange={(event) => setAcquiredOn(event.target.value)} />
        </Field>
        <Field label="Original shares">
          <TextInput inputMode="decimal" value={shares} onChange={(event) => setShares(event.target.value)} />
        </Field>
        <Field label="Price per share">
          <TextInput inputMode="decimal" value={cost} onChange={(event) => setCost(event.target.value)} />
        </Field>
        <Field label="Fee">
          <TextInput inputMode="decimal" value={fee} onChange={(event) => setFee(event.target.value)} />
        </Field>
        {error && <p className="text-sm text-loss">{error}</p>}
        <Button type="submit">Save slot</Button>
      </form>
    </Sheet>
  );
}

export function DividendDialog({
  open,
  holdingId,
  dividendId,
  onClose,
}: {
  open: boolean;
  holdingId?: string;
  dividendId?: string;
  onClose: () => void;
}) {
  const holdings = useBook((state) => state.holdings);
  const addDividend = useBook((state) => state.addDividend);
  const updateDividend = useBook((state) => state.updateDividend);
  const existing = useBook((state) => state.dividends.find((row) => row.id === dividendId));
  const lots = useBook((state) => state.lots);
  const sales = useBook((state) => state.sales);
  const [selected, setSelected] = useState(holdingId ?? holdings[0]?.id ?? "");
  const [exDate, setExDate] = useState(todayISO());
  const [payDate, setPayDate] = useState(todayISO());
  const [perShare, setPerShare] = useState("");
  const [shares, setShares] = useState("");
  const [tax, setTax] = useState("");
  const [reinvested, setReinvested] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const holding = holdings.find((row) => row.id === selected);

  useEffect(() => {
    if (!open) return;
    if (existing) {
      setSelected(existing.holdingId);
      setExDate(existing.exDate);
      setPayDate(existing.payDate);
      setPerShare(String(existing.perShare));
      setShares(String(existing.shares));
      setTax(existing.tax ? String(existing.tax) : "");
      setReinvested(existing.reinvested);
      setError(null);
      return;
    }
    const id = holdingId ?? useBook.getState().holdings[0]?.id ?? "";
    setSelected(id);
    const today = todayISO();
    setExDate(today);
    setPayDate(today);
    setPerShare("");
    setTax("");
    setReinvested(false);
    setError(null);
    const book = useBook.getState();
    setShares(id ? String(eligibleShares(book.lots, book.sales, id, today)) : "");
  }, [open, holdingId, existing]);

  function refreshShares(id: string, date: string) {
    setShares(String(eligibleShares(lots, sales, id, date)));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!holding) {
      setError("Choose a line.");
      return;
    }
    const amount = parseNum(perShare);
    const shareCount = parseNum(shares);
    if (amount == null || shareCount == null || shareCount < 0) {
      setError("Enter the dividend per share and the shares that received it.");
      return;
    }
    const taxValue = parseNum(tax) ?? 0;
    const row = {
      holdingId: holding.id,
      exDate,
      payDate: payDate || exDate,
      perShare: amount,
      shares: shareCount,
      currency: holding.currency,
      tax: taxValue,
      reinvested,
      // An edited row is yours now, so the next price refresh keeps it instead of re-importing it.
      source: "manual" as const,
      importKey: existing?.importKey ?? (existing?.source === "yahoo" ? existing.exDate : undefined),
    };
    if (existing) updateDividend(existing.id, row);
    else addDividend({ id: crypto.randomUUID(), ...row });
    onClose();
  }

  const gross = (parseNum(perShare) ?? 0) * (parseNum(shares) ?? 0);

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()} title={existing ? "Edit dividend" : "Dividend"} description="Gross distribution for the shares you held on the ex-date. Enter the tax actually withheld, or leave it empty for none.">
      <form className="flex flex-col gap-3" onSubmit={submit}>
        <Field label="Line">
          <SelectInput
            value={selected}
            onChange={(event) => {
              setSelected(event.target.value);
              refreshShares(event.target.value, exDate);
            }}
          >
            {holdings.map((row) => (
              <option key={row.id} value={row.id}>
                {row.symbol}
                {row.name && row.name !== row.symbol ? ` · ${row.name}` : ""}
              </option>
            ))}
          </SelectInput>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Ex-date">
            <TextInput
              type="date"
              value={exDate}
              onChange={(event) => {
                setExDate(event.target.value);
                refreshShares(selected, event.target.value);
              }}
            />
          </Field>
          <Field label="Pay date">
            <TextInput type="date" value={payDate} onChange={(event) => setPayDate(event.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Per share">
            <TextInput inputMode="decimal" value={perShare} onChange={(event) => setPerShare(event.target.value)} />
          </Field>
          <Field label="Shares eligible">
            <TextInput inputMode="decimal" value={shares} onChange={(event) => setShares(event.target.value)} />
          </Field>
        </div>
        <Field label="Tax withheld">
          <TextInput inputMode="decimal" value={tax} onChange={(event) => setTax(event.target.value)} placeholder="0" />
        </Field>
        <Button variant="surface" onClick={() => setTax(gross ? String(Math.round(gross * 0.25 * 100) / 100) : "")}>
          Use 25% withholding
        </Button>
        <label className="flex h-11 items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={reinvested} onChange={(event) => setReinvested(event.target.checked)} />
          Reinvested (still counts as income)
        </label>
        {error && <p className="text-sm text-loss">{error}</p>}
        <Button type="submit">{existing ? "Save changes" : "Save dividend"}</Button>
      </form>
    </Sheet>
  );
}
