import { useEffect, useState } from "react";
import { Button, Field, SelectInput, Sheet, TextInput } from "@/components/ui";
import { parseNum, todayISO } from "@/lib/format";
import { useBook } from "@/lib/portfolio/store";
import type { BenefitKind, Compounding, Currency, Deposit, RateKind } from "@/lib/portfolio/types";

const currencies: Currency[] = ["ILS", "USD", "EUR", "GBP"];

const emptyDeposit = () => ({
  bank: "",
  name: "",
  currency: "ILS" as Currency,
  principal: "",
  openedOn: todayISO(),
  maturesOn: "",
  rateKind: "fixed" as RateKind,
  apr: "",
  primeMargin: "-0.5",
  linkageFactor: "1",
  compounding: "monthly" as Compounding,
  notes: "",
  schedule: [{ date: todayISO(), apr: "" }],
});

export function DepositDialog({
  open,
  depositId,
  onClose,
}: {
  open: boolean;
  depositId?: string;
  onClose: () => void;
}) {
  const existing = useBook((state) => state.deposits.find((row) => row.id === depositId));
  const addDeposit = useBook((state) => state.addDeposit);
  const updateDeposit = useBook((state) => state.updateDeposit);
  const [form, setForm] = useState(emptyDeposit());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (!existing) {
      setForm(emptyDeposit());
    } else {
      setForm({
        bank: existing.bank,
        name: existing.name,
        currency: existing.currency,
        principal: String(existing.principal),
        openedOn: existing.openedOn,
        maturesOn: existing.maturesOn ?? "",
        rateKind: existing.rateKind,
        apr: String(existing.apr),
        primeMargin: String(existing.primeMargin),
        linkageFactor: String(existing.linkageFactor),
        compounding: existing.compounding,
        notes: existing.notes,
        schedule: existing.schedule.length
          ? existing.schedule.map((point) => ({ date: point.date, apr: String(point.apr) }))
          : [{ date: existing.openedOn, apr: String(existing.apr) }],
      });
    }
    setError(null);
  }, [open, existing]);

  function set<K extends keyof ReturnType<typeof emptyDeposit>>(key: K, value: ReturnType<typeof emptyDeposit>[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const principal = parseNum(form.principal);
    const apr = parseNum(form.apr) ?? 0;
    if (!form.bank.trim() || !form.name.trim() || principal == null || principal < 0) {
      setError("Bank, name, and principal are required.");
      return;
    }
    const schedule = form.schedule
      .map((point) => ({ date: point.date, apr: parseNum(point.apr) }))
      .filter((point): point is { date: string; apr: number } => point.apr != null && point.date !== "");
    const deposit: Deposit = {
      id: existing?.id ?? crypto.randomUUID(),
      bank: form.bank.trim(),
      name: form.name.trim(),
      currency: form.currency,
      principal,
      openedOn: form.openedOn,
      maturesOn: form.maturesOn || null,
      rateKind: form.rateKind,
      apr,
      primeMargin: parseNum(form.primeMargin) ?? 0,
      linkageFactor: parseNum(form.linkageFactor) ?? 1,
      compounding: form.compounding,
      schedule,
      notes: form.notes.trim(),
      closedOn: existing?.closedOn ?? null,
    };
    if (existing) updateDeposit(existing.id, deposit);
    else addDeposit(deposit);
    onClose();
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={existing ? "Edit deposit" : "Bank deposit"}
      description="Fixed, prime-linked, CPI-linked, or a rate that changes over time."
    >
      <form className="flex flex-col gap-3" onSubmit={submit}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Bank">
            <TextInput value={form.bank} onChange={(event) => set("bank", event.target.value)} list="banks" />
          </Field>
          <Field label="Name">
            <TextInput value={form.name} onChange={(event) => set("name", event.target.value)} placeholder="Yearly shekel deposit" />
          </Field>
        </div>
        <datalist id="banks">
          {["Hapoalim", "Leumi", "Discount", "Mizrahi-Tefahot", "FIBI", "Mercantile", "One Zero", "Pepper"].map((bank) => (
            <option key={bank} value={bank} />
          ))}
        </datalist>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Principal">
            <TextInput inputMode="decimal" value={form.principal} onChange={(event) => set("principal", event.target.value)} />
          </Field>
          <Field label="Currency">
            <SelectInput value={form.currency} onChange={(event) => set("currency", event.target.value as Currency)}>
              {currencies.map((currency) => (
                <option key={currency}>{currency}</option>
              ))}
            </SelectInput>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Opened">
            <TextInput type="date" value={form.openedOn} onChange={(event) => set("openedOn", event.target.value)} />
          </Field>
          <Field label="Matures">
            <TextInput type="date" value={form.maturesOn} onChange={(event) => set("maturesOn", event.target.value)} />
          </Field>
        </div>
        <Field label="Rate">
          <SelectInput value={form.rateKind} onChange={(event) => set("rateKind", event.target.value as RateKind)}>
            <option value="fixed">Fixed nominal</option>
            <option value="prime">Prime-linked</option>
            <option value="cpi">CPI-linked (real)</option>
            <option value="adjusted">Adjusted over time</option>
          </SelectInput>
        </Field>
        {form.rateKind === "prime" ? (
          <Field label="Margin vs prime, in points">
            <TextInput inputMode="decimal" value={form.primeMargin} onChange={(event) => set("primeMargin", event.target.value)} />
          </Field>
        ) : (
          <Field label={form.rateKind === "cpi" ? "Real annual rate %" : "Annual rate %"}>
            <TextInput inputMode="decimal" value={form.apr} onChange={(event) => set("apr", event.target.value)} />
          </Field>
        )}
        {form.rateKind === "cpi" && (
          <Field label="Index factor (current CPI ÷ CPI at start)">
            <TextInput inputMode="decimal" value={form.linkageFactor} onChange={(event) => set("linkageFactor", event.target.value)} />
          </Field>
        )}
        {form.rateKind === "adjusted" && (
          <div className="flex flex-col gap-2">
            {form.schedule.map((point, index) => (
              <div key={index} className="grid grid-cols-2 gap-2">
                <TextInput
                  type="date"
                  value={point.date}
                  aria-label="Rate change date"
                  onChange={(event) =>
                    set(
                      "schedule",
                      form.schedule.map((row, rowIndex) => (rowIndex === index ? { ...row, date: event.target.value } : row)),
                    )
                  }
                />
                <TextInput
                  inputMode="decimal"
                  value={point.apr}
                  placeholder="Rate %"
                  aria-label="Rate percent"
                  onChange={(event) =>
                    set(
                      "schedule",
                      form.schedule.map((row, rowIndex) => (rowIndex === index ? { ...row, apr: event.target.value } : row)),
                    )
                  }
                />
              </div>
            ))}
            <Button
              variant="ghost"
              onClick={() => set("schedule", [...form.schedule, { date: todayISO(), apr: "" }])}
            >
              Add a rate change
            </Button>
          </div>
        )}
        <Field label="Compounding">
          <SelectInput value={form.compounding} onChange={(event) => set("compounding", event.target.value as Compounding)}>
            <option value="daily">Daily</option>
            <option value="monthly">Monthly</option>
            <option value="simple">Simple</option>
            <option value="maturity">Simple, paid at maturity</option>
          </SelectInput>
        </Field>
        <Field label="Notes">
          <TextInput value={form.notes} onChange={(event) => set("notes", event.target.value)} />
        </Field>
        {error && <p className="text-sm text-loss">{error}</p>}
        <Button type="submit">{existing ? "Save deposit" : "Add deposit"}</Button>
      </form>
    </Sheet>
  );
}

export function BenefitDialog({
  open,
  kind,
  accountId,
  onClose,
}: {
  open: boolean;
  kind: BenefitKind;
  accountId?: string;
  onClose: () => void;
}) {
  const existing = useBook((state) => state.benefits.find((row) => row.id === accountId));
  const addBenefit = useBook((state) => state.addBenefit);
  const updateBenefit = useBook((state) => state.updateBenefit);
  const [provider, setProvider] = useState("");
  const [planName, setPlanName] = useState("");
  const [policyNumber, setPolicyNumber] = useState("");
  const [balance, setBalance] = useState("");
  const [asOf, setAsOf] = useState(todayISO());
  const [feeDeposit, setFeeDeposit] = useState("");
  const [feeBalance, setFeeBalance] = useState("");
  const [monthly, setMonthly] = useState("");
  const [availableOn, setAvailableOn] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const title = (existing?.kind ?? kind) === "pension" ? "Pension" : "Keren Hishtalmut";
  const isStudy = (existing?.kind ?? kind) === "hishtalmut";

  useEffect(() => {
    if (!open) return;
    setProvider(existing?.provider ?? "");
    setPlanName(existing?.planName ?? "");
    setPolicyNumber(existing?.policyNumber ?? "");
    setBalance(existing ? String(existing.balance) : "");
    setAsOf(existing?.asOf || todayISO());
    setFeeDeposit(existing?.mgmtFeeDeposit != null ? String(existing.mgmtFeeDeposit) : "");
    setFeeBalance(existing?.mgmtFeeBalance != null ? String(existing.mgmtFeeBalance) : "");
    setMonthly(existing?.monthlyContribution != null ? String(existing.monthlyContribution) : "");
    setAvailableOn(existing?.availableOn ?? "");
    setNote(existing?.sourceNote ?? "");
    setError(null);
  }, [open, existing]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const amount = parseNum(balance);
    if (!provider.trim() || amount == null) {
      setError("Provider and balance are required.");
      return;
    }
    const account = {
      id: existing?.id ?? crypto.randomUUID(),
      kind: existing?.kind ?? kind,
      provider: provider.trim(),
      planName: planName.trim(),
      policyNumber: policyNumber.trim(),
      currency: "ILS" as const,
      balance: amount,
      asOf,
      mgmtFeeDeposit: parseNum(feeDeposit),
      mgmtFeeBalance: parseNum(feeBalance),
      monthlyContribution: parseNum(monthly),
      sourceNote: note.trim(),
      availableOn: isStudy && availableOn ? availableOn : null,
      snapshots: existing?.snapshots ?? [
        { id: crypto.randomUUID(), date: asOf, balance: amount, contribution: 0, note: "Opening balance" },
      ],
    };
    if (existing) updateBenefit(existing.id, account);
    else addBenefit(account);
    onClose();
  }

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()} title={title} description="Balance after fees.">
      <form className="flex flex-col gap-3" onSubmit={submit}>
        <Field label="Provider">
          <TextInput value={provider} onChange={(event) => setProvider(event.target.value)} list="providers" />
        </Field>
        <datalist id="providers">
          {["Menora", "Migdal", "Harel", "Clal", "Phoenix", "Meitav", "Altshuler Shaham", "More", "Yelin Lapidot", "Analyst"].map(
            (name) => (
              <option key={name} value={name} />
            ),
          )}
        </datalist>
        <Field label="Plan / track">
          <TextInput value={planName} onChange={(event) => setPlanName(event.target.value)} placeholder="מסלול מניות" dir="auto" />
        </Field>
        <Field label="Policy number">
          <TextInput value={policyNumber} onChange={(event) => setPolicyNumber(event.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Balance (ILS)">
            <TextInput inputMode="decimal" value={balance} onChange={(event) => setBalance(event.target.value)} />
          </Field>
          <Field label="Statement date">
            <TextInput type="date" value={asOf} onChange={(event) => setAsOf(event.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Fee on deposit %">
            <TextInput inputMode="decimal" value={feeDeposit} onChange={(event) => setFeeDeposit(event.target.value)} placeholder="דמי ניהול מהפקדה" />
          </Field>
          <Field label="Fee on balance %">
            <TextInput inputMode="decimal" value={feeBalance} onChange={(event) => setFeeBalance(event.target.value)} placeholder="דמי ניהול מצבירה" />
          </Field>
        </div>
        <Field label="Monthly contribution">
          <TextInput inputMode="decimal" value={monthly} onChange={(event) => setMonthly(event.target.value)} />
        </Field>
        {isStudy && (
          <Field label="Available from">
            <TextInput type="date" value={availableOn} onChange={(event) => setAvailableOn(event.target.value)} />
          </Field>
        )}
        <Field label="Where this figure came from">
          <TextInput value={note} onChange={(event) => setNote(event.target.value)} placeholder="Q3 report" />
        </Field>
        {error && <p className="text-sm text-loss">{error}</p>}
        <Button type="submit">Save {title.toLowerCase()}</Button>
      </form>
    </Sheet>
  );
}

export function SnapshotDialog({
  open,
  accountId,
  onClose,
}: {
  open: boolean;
  accountId?: string;
  onClose: () => void;
}) {
  const addSnapshot = useBook((state) => state.addSnapshot);
  const [date, setDate] = useState(todayISO());
  const [balance, setBalance] = useState("");
  const [contribution, setContribution] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDate(todayISO());
    setBalance("");
    setContribution("");
    setNote("");
    setError(null);
  }, [open, accountId]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!accountId) return;
    const amount = parseNum(balance);
    if (amount == null) {
      setError("Enter the balance from the statement.");
      return;
    }
    addSnapshot(accountId, {
      id: crypto.randomUUID(),
      date,
      balance: amount,
      contribution: parseNum(contribution) ?? 0,
      note: note.trim(),
    });
    onClose();
  }

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()} title="Record a statement" description="Each quarter's balance becomes the new current figure and stays in the history.">
      <form className="flex flex-col gap-3" onSubmit={submit}>
        <Field label="Statement date">
          <TextInput type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </Field>
        <Field label="Balance">
          <TextInput inputMode="decimal" value={balance} onChange={(event) => setBalance(event.target.value)} />
        </Field>
        <Field label="Deposited this period">
          <TextInput inputMode="decimal" value={contribution} onChange={(event) => setContribution(event.target.value)} placeholder="0" />
        </Field>
        <Field label="Note">
          <TextInput value={note} onChange={(event) => setNote(event.target.value)} placeholder="Q3 דוח" />
        </Field>
        {error && <p className="text-sm text-loss">{error}</p>}
        <Button type="submit">Save statement</Button>
      </form>
    </Sheet>
  );
}
