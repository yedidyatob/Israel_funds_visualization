import { Link, useRouterState } from "@tanstack/react-router";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { BookOpen, Coins, Landmark, Layers, MessageSquare, Plus, RefreshCw } from "lucide-react";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { FeedbackDialog } from "@/components/feedback-dialog";
import { BenefitDialog, DepositDialog, SnapshotDialog } from "@/components/savings-dialogs";
import { BuyDialog, DividendDialog, LotDialog, SellDialog } from "@/components/trade-dialogs";
import { useRefreshQuotes } from "@/components/use-refresh";
import { useBook } from "@/lib/portfolio/store";
import type { BenefitKind, Currency } from "@/lib/portfolio/types";
import { cn } from "@/lib/utils";

export type DialogState =
  | { name: "buy"; holdingId?: string }
  | { name: "sell"; lotId: string }
  | { name: "lot"; lotId: string }
  | { name: "dividend"; holdingId?: string; dividendId?: string }
  | { name: "deposit"; depositId?: string }
  | { name: "benefit"; kind: BenefitKind; accountId?: string }
  | { name: "snapshot"; accountId: string }
  | { name: "feedback" };

type UiValue = {
  open: (dialog: DialogState) => void;
  close: () => void;
};

const UiContext = createContext<UiValue | null>(null);

export function useUi() {
  const value = useContext(UiContext);
  if (!value) throw new Error("Dialogs are only available inside the app shell.");
  return value;
}

const NAV = [
  { to: "/", label: "Book", icon: BookOpen },
  { to: "/holdings", label: "Holdings", icon: Layers },
  { to: "/income", label: "Income", icon: Coins },
  { to: "/savings", label: "Savings", icon: Landmark },
] as const;

let refreshedOnce = false;

export function Shell({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const { refresh, busy } = useRefreshQuotes();
  const settings = useBook((state) => state.settings);
  const notice = useBook((state) => state.notice);
  const updateSettings = useBook((state) => state.updateSettings);
  const path = useRouterState({ select: (state) => state.location.pathname });

  useEffect(() => {
    if (refreshedOnce) return;
    refreshedOnce = true;
    void refresh();
  }, [refresh]);

  const ui: UiValue = {
    open: (next) => setDialog(next),
    close: () => setDialog(null),
  };

  return (
    <UiContext.Provider value={ui}>
      <div className="min-h-screen bg-bg text-ink">
        <header className="sticky top-0 z-30 border-b border-line bg-bg/95">
          <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-3">
            <Link to="/" className="mr-auto font-display text-2xl leading-none text-ink">
              Cheshbon
            </Link>
            <div className="flex rounded-md border border-line">
              {(["ILS", "USD", "EUR", "GBP"] as Currency[]).map((currency) => (
                <button
                  key={currency}
                  type="button"
                  className={cn(
                    "h-11 px-2 text-xs font-medium",
                    settings.displayCurrency === currency ? "bg-primary text-primary-fg" : "text-muted",
                  )}
                  onClick={() => updateSettings({ displayCurrency: currency })}
                  aria-pressed={settings.displayCurrency === currency}
                >
                  {currency}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="grid size-11 place-items-center rounded-md border border-line bg-surface text-ink disabled:opacity-50"
              onClick={() => void refresh()}
              disabled={busy}
              aria-label="Refresh last closes"
            >
              <RefreshCw className={cn("size-5", busy && "animate-spin")} />
            </button>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  className="grid size-11 place-items-center rounded-md bg-primary text-primary-fg"
                  aria-label="Add to the book"
                >
                  <Plus className="size-5" />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  align="end"
                  sideOffset={8}
                  className="z-50 min-w-56 rounded-lg border border-line bg-surface p-1 shadow-lg"
                >
                  <MenuItem onSelect={() => ui.open({ name: "buy" })}>Buy a slot</MenuItem>
                  <MenuItem onSelect={() => ui.open({ name: "dividend" })}>Record a dividend</MenuItem>
                  <MenuItem onSelect={() => ui.open({ name: "deposit" })}>Bank deposit</MenuItem>
                  <MenuItem onSelect={() => ui.open({ name: "benefit", kind: "pension" })}>Pension</MenuItem>
                  <MenuItem onSelect={() => ui.open({ name: "benefit", kind: "hishtalmut" })}>
                    Keren Hishtalmut
                  </MenuItem>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>
          <div className="mx-auto hidden max-w-3xl gap-1 px-4 pb-3 md:flex">
            <NavLinks path={path} onFeedback={() => ui.open({ name: "feedback" })} />
          </div>
        </header>
        <main className="mx-auto w-full max-w-3xl px-4 pt-5 pb-28 md:pb-16">
          <p className="mb-4 text-sm text-muted">
            {settings.bookName} · valued at the last close
            {notice ? ` · ${notice}` : ""}
          </p>
          {children}
        </main>
        <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface md:hidden">
          <div className="mx-auto flex max-w-3xl">
            <NavLinks path={path} onFeedback={() => ui.open({ name: "feedback" })} />
          </div>
        </nav>
        <BuyDialog open={dialog?.name === "buy"} holdingId={dialog?.name === "buy" ? dialog.holdingId : undefined} onClose={ui.close} />
        <SellDialog open={dialog?.name === "sell"} lotId={dialog?.name === "sell" ? dialog.lotId : undefined} onClose={ui.close} />
        <LotDialog open={dialog?.name === "lot"} lotId={dialog?.name === "lot" ? dialog.lotId : undefined} onClose={ui.close} />
        <DividendDialog
          open={dialog?.name === "dividend"}
          holdingId={dialog?.name === "dividend" ? dialog.holdingId : undefined}
          dividendId={dialog?.name === "dividend" ? dialog.dividendId : undefined}
          onClose={ui.close}
        />
        <DepositDialog
          open={dialog?.name === "deposit"}
          depositId={dialog?.name === "deposit" ? dialog.depositId : undefined}
          onClose={ui.close}
        />
        <BenefitDialog
          open={dialog?.name === "benefit"}
          kind={dialog?.name === "benefit" ? dialog.kind : "pension"}
          accountId={dialog?.name === "benefit" ? dialog.accountId : undefined}
          onClose={ui.close}
        />
        <SnapshotDialog
          open={dialog?.name === "snapshot"}
          accountId={dialog?.name === "snapshot" ? dialog.accountId : undefined}
          onClose={ui.close}
        />
        <FeedbackDialog open={dialog?.name === "feedback"} onClose={ui.close} />
      </div>
    </UiContext.Provider>
  );
}

function MenuItem({ onSelect, children }: { onSelect: () => void; children: ReactNode }) {
  return (
    <DropdownMenu.Item
      onSelect={onSelect}
      className="flex h-11 cursor-pointer items-center rounded-md px-3 text-sm text-ink outline-none data-[highlighted]:bg-surface-2"
    >
      {children}
    </DropdownMenu.Item>
  );
}

function NavLinks({ path, onFeedback }: { path: string; onFeedback: () => void }) {
  return (
    <>
      {NAV.map((item) => {
        const active = item.to === "/" ? path === "/" : path.startsWith(item.to);
        const Icon = item.icon;
        return (
          <Link
            key={item.to}
            to={item.to}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-16 flex-1 flex-col items-center justify-center gap-1 text-xs md:h-11 md:flex-none md:flex-row md:rounded-md md:px-3",
              active ? "font-medium text-primary" : "text-muted",
            )}
          >
            <Icon className="size-5" />
            {item.label}
          </Link>
        );
      })}
      <button
        type="button"
        onClick={onFeedback}
        className="flex h-16 flex-1 flex-col items-center justify-center gap-1 text-xs text-muted md:h-11 md:flex-none md:flex-row md:rounded-md md:px-3"
      >
        <MessageSquare className="size-5" />
        Feedback
      </button>
    </>
  );
}
