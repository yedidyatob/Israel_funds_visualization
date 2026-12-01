import { createFileRoute } from "@tanstack/react-router";
import { useUi } from "@/components/shell";
import { Button } from "@/components/ui";
import { formatDate, formatMoney, formatPlainPct, formatSignedMoney, rateKindLabel, todayISO } from "@/lib/format";
import { currentApr, depositValue, summarize } from "@/lib/portfolio/calc";
import { economicGain, fxFromSettings, rateCaption, type FxTable } from "@/lib/portfolio/fx";
import { useBook } from "@/lib/portfolio/store";
import type { BenefitAccount, Currency, Deposit } from "@/lib/portfolio/types";

export const Route = createFileRoute("/savings")({
  component: SavingsPage,
});

function SavingsPage() {
  const book = useBook();
  const ui = useUi();
  const summary = summarize(book);
  const removeDeposit = useBook((state) => state.removeDeposit);
  const updateDeposit = useBook((state) => state.updateDeposit);
  const removeBenefit = useBook((state) => state.removeBenefit);
  const removeSnapshot = useBook((state) => state.removeSnapshot);
  const today = todayISO();
  const openDeposits = book.deposits.filter((row) => !row.closedOn);
  const closedDeposits = book.deposits.filter((row) => row.closedOn);
  const pensions = book.benefits.filter((row) => row.kind === "pension");
  const studies = book.benefits.filter((row) => row.kind === "hishtalmut");

  return (
    <div>
      <h2 className="font-display text-3xl">Savings</h2>

      <section className="mt-8">
        <div className="flex items-baseline justify-between">
          <h3 className="font-display text-2xl">Bank deposits</h3>
          <Button variant="ghost" className="px-2" onClick={() => ui.open({ name: "deposit" })}>
            Add
          </Button>
        </div>
        <p className="text-sm text-muted">
          Accrued value {formatMoney(summary.depositValue, summary.display)} · gain{" "}
          {formatSignedMoney(summary.depositInterest, summary.display)}
        </p>
        {!openDeposits.length && (
          <p className="mt-3 text-sm text-muted">{closedDeposits.length ? "No open deposits." : "No deposits yet."}</p>
        )}
        <ul className="mt-2 divide-y divide-line border-y border-line">
          {openDeposits.map((deposit) => (
            <DepositRow
              key={deposit.id}
              deposit={deposit}
              prime={book.settings.primeRate}
              today={today}
              display={summary.display}
              fx={fxFromSettings(book.settings)}
              onEdit={() => ui.open({ name: "deposit", depositId: deposit.id })}
              onClose={() => {
                if (window.confirm("Mark this deposit as redeemed? It leaves your net worth. Its history stays under Closed deposits.")) {
                  updateDeposit(deposit.id, { closedOn: today });
                }
              }}
              onRemove={() => {
                if (window.confirm("Remove this deposit?")) removeDeposit(deposit.id);
              }}
            />
          ))}
        </ul>
        {closedDeposits.length > 0 && (
          <details className="mt-4">
            <summary className="flex h-11 cursor-pointer items-center text-sm text-muted">
              Closed deposits ({closedDeposits.length})
            </summary>
            <ul className="divide-y divide-line border-y border-line">
              {closedDeposits.map((deposit) => (
                <DepositRow
                  key={deposit.id}
                  deposit={deposit}
                  prime={book.settings.primeRate}
                  today={today}
                  display={summary.display}
                  fx={fxFromSettings(book.settings)}
                  onEdit={() => ui.open({ name: "deposit", depositId: deposit.id })}
                  onReopen={() => updateDeposit(deposit.id, { closedOn: null })}
                  onRemove={() => {
                    if (window.confirm("Remove this deposit and its history?")) removeDeposit(deposit.id);
                  }}
                />
              ))}
            </ul>
          </details>
        )}
      </section>

      <BenefitSection
        title="Pension"
        hebrew="פנסיה"
        accounts={pensions}
        onAdd={() => ui.open({ name: "benefit", kind: "pension" })}
        onEdit={(id) => ui.open({ name: "benefit", kind: "pension", accountId: id })}
        onStatement={(id) => ui.open({ name: "snapshot", accountId: id })}
        onRemove={(id) => {
          if (window.confirm("Remove this pension?")) removeBenefit(id);
        }}
        onRemoveSnapshot={removeSnapshot}
      />
      <BenefitSection
        title="Keren Hishtalmut"
        hebrew="קרן השתלמות"
        accounts={studies}
        onAdd={() => ui.open({ name: "benefit", kind: "hishtalmut" })}
        onEdit={(id) => ui.open({ name: "benefit", kind: "hishtalmut", accountId: id })}
        onStatement={(id) => ui.open({ name: "snapshot", accountId: id })}
        onRemove={(id) => {
          if (window.confirm("Remove this keren hishtalmut?")) removeBenefit(id);
        }}
        onRemoveSnapshot={removeSnapshot}
      />
    </div>
  );
}

function DepositRow({
  deposit,
  prime,
  today,
  display,
  fx,
  onEdit,
  onClose,
  onReopen,
  onRemove,
}: {
  deposit: Deposit;
  prime: number;
  today: string;
  display: Currency;
  fx: FxTable;
  onEdit: () => void;
  onClose?: () => void;
  onReopen?: () => void;
  onRemove: () => void;
}) {
  const closed = Boolean(deposit.closedOn);
  const value = depositValue(deposit, prime, today);
  const interest = value - deposit.principal;
  const showFx = deposit.currency !== display;
  const gain = showFx
    ? economicGain(deposit.principal, value, deposit.currency, display, deposit.openedOn, "spot", fx)
    : null;
  const caption = showFx ? rateCaption(deposit.currency, display, deposit.openedOn, "spot", fx) : null;
  const apr = currentApr(deposit, prime, today);
  const matured = Boolean(deposit.maturesOn && deposit.maturesOn < today);
  const rate =
    deposit.rateKind === "prime"
      ? `Prime ${formatPlainPct(deposit.primeMargin)} · now ${apr == null ? "—" : `${apr.toFixed(2)}%`}`
      : deposit.rateKind === "cpi"
        ? `Real ${deposit.apr.toFixed(2)}% · index ×${deposit.linkageFactor}`
        : `${rateKindLabel[deposit.rateKind]} ${apr == null ? "" : `${apr.toFixed(2)}%`}`;

  return (
    <li className="py-4">
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <p className="font-medium">{deposit.name}</p>
          <p className="text-sm text-muted" dir="auto">
            {deposit.bank}
            {closed ? ` · redeemed ${formatDate(deposit.closedOn ?? today)}` : matured ? " · matured" : ""}
          </p>
        </div>
        <div className="text-right">
          <p className="font-display text-2xl tabular-nums">{formatMoney(value, deposit.currency)}</p>
          <p className={interest >= 0 ? "text-sm text-gain" : "text-sm text-loss"}>
            {formatSignedMoney(interest, deposit.currency)} interest
          </p>
          {gain != null && (
            <p className={gain >= 0 ? "text-sm text-gain" : "text-sm text-loss"}>
              {formatSignedMoney(gain, display)} in {display}
            </p>
          )}
          {caption && <p className="text-xs text-muted">{caption}</p>}
        </div>
      </div>
      <p className="mt-2 text-sm text-muted">
        {rate} · {deposit.compounding === "maturity" ? "simple, paid at maturity" : `${deposit.compounding} compounding`} · opened{" "}
        {formatDate(deposit.openedOn)}
        {deposit.maturesOn ? ` · matures ${formatDate(deposit.maturesOn)}` : ""}
      </p>
      {deposit.notes && <p className="mt-1 text-sm text-muted">{deposit.notes}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {onClose && (
          <Button variant="surface" className="px-3" onClick={onClose}>
            Mark redeemed
          </Button>
        )}
        {onReopen && (
          <Button variant="surface" className="px-3" onClick={onReopen}>
            Reopen
          </Button>
        )}
        <Button variant="ghost" className="px-3" onClick={onEdit}>
          Edit
        </Button>
        <Button variant="danger" className="px-3" onClick={onRemove}>
          Remove
        </Button>
      </div>
    </li>
  );
}

function BenefitSection({
  title,
  hebrew,
  accounts,
  onAdd,
  onEdit,
  onStatement,
  onRemove,
  onRemoveSnapshot,
}: {
  title: string;
  hebrew: string;
  accounts: BenefitAccount[];
  onAdd: () => void;
  onEdit: (id: string) => void;
  onStatement: (id: string) => void;
  onRemove: (id: string) => void;
  onRemoveSnapshot: (accountId: string, snapshotId: string) => void;
}) {
  return (
    <section className="mt-8">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-display text-2xl">
          {title} <span className="text-base text-muted">{hebrew}</span>
        </h3>
        <Button variant="ghost" className="px-2" onClick={onAdd}>
          Add
        </Button>
      </div>
      {!accounts.length && (
        <p className="mt-2 text-sm text-muted">Nothing recorded.</p>
      )}
      <ul className="mt-2 divide-y divide-line border-y border-line">
        {accounts.map((account) => (
          <li key={account.id} className="py-4">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <p className="font-medium">{account.provider}</p>
                <p className="text-sm text-muted" dir="auto">
                  {account.planName || "No track named"}
                  {account.policyNumber ? ` · ${account.policyNumber}` : ""}
                </p>
              </div>
              <div className="text-right">
                <p className="font-display text-2xl tabular-nums">{formatMoney(account.balance, account.currency)}</p>
                <p className="text-sm text-muted">as of {formatDate(account.asOf)}</p>
                {account.kind === "hishtalmut" && (
                  <p className="text-sm text-muted">
                    {account.availableOn ? `Available ${formatDate(account.availableOn)}` : "Availability date not set"}
                  </p>
                )}
              </div>
            </div>
            <p className="mt-2 text-sm text-muted">
              {account.mgmtFeeDeposit != null ? `Fee on deposit ${account.mgmtFeeDeposit}%` : "Deposit fee not set"}
              {" · "}
              {account.mgmtFeeBalance != null ? `fee on balance ${account.mgmtFeeBalance}%` : "balance fee not set"}
              {account.monthlyContribution != null
                ? ` · ${formatMoney(account.monthlyContribution, account.currency)} / month`
                : ""}
            </p>
            {account.sourceNote && <p className="mt-1 text-sm text-muted">{account.sourceNote}</p>}
            {account.snapshots.length > 0 && (
              <ul className="mt-2 text-sm text-muted">
                {account.snapshots.map((snapshot) => (
                  <li key={snapshot.id} className="flex items-baseline justify-between gap-3 py-1">
                    <span>
                      {formatDate(snapshot.date)} · {formatMoney(snapshot.balance, account.currency)}
                      {snapshot.contribution ? ` · in ${formatMoney(snapshot.contribution, account.currency)}` : ""}
                      {snapshot.note ? ` · ${snapshot.note}` : ""}
                    </span>
                    <button type="button" className="text-loss" onClick={() => onRemoveSnapshot(account.id, snapshot.id)}>
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              <Button variant="surface" className="px-3" onClick={() => onStatement(account.id)}>
                Record statement
              </Button>
              <Button variant="ghost" className="px-3" onClick={() => onEdit(account.id)}>
                Edit
              </Button>
              <Button variant="danger" className="px-3" onClick={() => onRemove(account.id)}>
                Remove
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
