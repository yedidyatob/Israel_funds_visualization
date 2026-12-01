import { create } from "zustand";
import { persist } from "zustand/middleware";
import { round } from "@/lib/format";
import { applyAgorotScale, isIsraeliEtf, shekelQuote } from "@/lib/portfolio/agorot";
import { openShares } from "@/lib/portfolio/calc";
import { normalizeSeries, type FxUpdate } from "@/lib/portfolio/fx";
import { cloneSeed } from "@/lib/portfolio/seed";
import type {
  BenefitAccount,
  BookData,
  Deposit,
  Dividend,
  Holding,
  Lot,
  Sale,
  Settings,
  Snapshot,
} from "@/lib/portfolio/types";

const EPS = 1e-6;

export type QuotePatch = {
  holdingId: string;
  price: number;
  prior: number | null;
  asOf: string | null;
  source: "yahoo" | "bizportal";
};

type Actions = {
  /** Holdings whose last refresh found no price. Not saved. */
  failedQuotes: string[];
  setFailedQuotes: (checked: string[], failed: string[]) => void;
  notice: string | null;
  setNotice: (notice: string | null) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  buyNew: (holding: Holding, lot: Lot) => void;
  addLot: (lot: Lot) => { ok: true } | { ok: false; error: string };
  updateLot: (lotId: string, patch: Pick<Lot, "acquiredOn" | "shares" | "costPerShare" | "fee">) => { ok: true } | { ok: false; error: string };
  removeLot: (lotId: string) => void;
  sellLot: (input: { lotId: string; soldOn: string; shares: number; pricePerShare: number; fee: number }) => { ok: true } | { ok: false; error: string };
  removeSale: (saleId: string) => void;
  updateHolding: (holdingId: string, patch: Partial<Holding>) => void;
  applyQuotes: (quotes: QuotePatch[], fx?: FxUpdate) => void;
  addDividend: (dividend: Dividend) => void;
  updateDividend: (dividendId: string, patch: Partial<Omit<Dividend, "id">>) => void;
  removeDividend: (dividendId: string) => void;
  replaceYahooDividends: (holdingId: string, rows: Dividend[]) => void;
  removeHolding: (holdingId: string) => void;
  addDeposit: (deposit: Deposit) => void;
  updateDeposit: (depositId: string, patch: Partial<Deposit>) => void;
  removeDeposit: (depositId: string) => void;
  addBenefit: (account: BenefitAccount) => void;
  updateBenefit: (accountId: string, patch: Partial<BenefitAccount>) => void;
  removeBenefit: (accountId: string) => void;
  addSnapshot: (accountId: string, snapshot: Snapshot) => void;
  removeSnapshot: (accountId: string, snapshotId: string) => void;
  replaceSecurities: (data: Pick<BookData, "holdings" | "lots" | "sales"> & { bookName?: string }) => void;
  mergeSecurities: (data: Pick<BookData, "holdings" | "lots" | "sales">) => void;
  replaceBook: (data: BookData) => void;
  resetBook: () => void;
};

export type Store = BookData & Actions;

export const useBook = create<Store>()(
  persist(
    (set, get) => ({
      ...cloneSeed(),
      notice: null,
      failedQuotes: [],
      setFailedQuotes: (checked, failed) =>
        set((state) => ({
          failedQuotes: [...state.failedQuotes.filter((id) => !checked.includes(id)), ...failed],
        })),
      setNotice: (notice) => set({ notice }),
      updateSettings: (patch) => set((state) => ({ settings: { ...state.settings, ...patch } })),
      buyNew: (holding, lot) =>
        set((state) => ({
          holdings: [holding, ...state.holdings.filter((row) => row.id !== holding.id)],
          lots: [lot, ...state.lots],
        })),
      addLot: (lot) => {
        const holding = get().holdings.find((row) => row.id === lot.holdingId);
        if (!holding) return { ok: false, error: "That line no longer exists." };
        if (lot.shares <= 0 || lot.costPerShare < 0) return { ok: false, error: "Enter shares and a cost." };
        set((state) => ({ lots: [lot, ...state.lots] }));
        return { ok: true };
      },
      updateLot: (lotId, patch) => {
        const state = get();
        const lot = state.lots.find((row) => row.id === lotId);
        if (!lot) return { ok: false, error: "Slot not found." };
        const sold = lot.shares - openShares(lot, state.sales);
        if (patch.shares + EPS < sold) {
          return { ok: false, error: `This slot already sold ${sold} shares.` };
        }
        set({
          lots: state.lots.map((row) => (row.id === lotId ? { ...row, ...patch, shares: round(patch.shares) } : row)),
        });
        return { ok: true };
      },
      removeLot: (lotId) =>
        set((state) => ({
          lots: state.lots.filter((row) => row.id !== lotId),
          sales: state.sales.filter((row) => row.lotId !== lotId),
        })),
      sellLot: (input) => {
        const state = get();
        const lot = state.lots.find((row) => row.id === input.lotId);
        if (!lot) return { ok: false, error: "Slot not found." };
        const open = openShares(lot, state.sales);
        if (input.shares <= 0) return { ok: false, error: "Enter how many shares to sell." };
        if (input.shares > open + EPS) return { ok: false, error: `Only ${open} shares are still open.` };
        if (!input.soldOn) return { ok: false, error: "Choose a sell date." };
        if (input.pricePerShare < 0) return { ok: false, error: "Enter a sell price." };
        const sale: Sale = {
          id: crypto.randomUUID(),
          lotId: lot.id,
          holdingId: lot.holdingId,
          soldOn: input.soldOn,
          shares: round(Math.min(input.shares, open)),
          pricePerShare: input.pricePerShare,
          fee: input.fee || 0,
        };
        set({ sales: [sale, ...state.sales] });
        return { ok: true };
      },
      removeSale: (saleId) => set((state) => ({ sales: state.sales.filter((row) => row.id !== saleId) })),
      updateHolding: (holdingId, patch) =>
        set((state) => ({
          holdings: state.holdings.map((row) => (row.id === holdingId ? { ...row, ...patch } : row)),
        })),
      applyQuotes: (quotes, fx) =>
        set((state) => {
          const settings = { ...state.settings };
          if (fx) {
            if (fx.usdIls && fx.usdIls > 0) settings.usdIls = fx.usdIls;
            if (fx.eurIls && fx.eurIls > 0) settings.eurIls = fx.eurIls;
            if (fx.gbpIls && fx.gbpIls > 0) settings.gbpIls = fx.gbpIls;
            if (fx.primeRate && fx.primeRate > 0) settings.primeRate = fx.primeRate;
            if (fx.asOf) settings.fxAsOf = fx.asOf;
            if (fx.usdHistory?.length) settings.fxUsd = normalizeSeries(fx.usdHistory);
            if (fx.eurHistory?.length) settings.fxEur = normalizeSeries(fx.eurHistory);
            if (fx.gbpHistory?.length) settings.fxGbp = normalizeSeries(fx.gbpHistory);
          }
          return {
            settings,
            holdings: state.holdings.map((holding) => {
              const quote = quotes.find((row) => row.holdingId === holding.id);
              if (!quote) return holding;
              return {
                ...holding,
                lastClose: isIsraeliEtf(holding) ? shekelQuote(quote.price) : quote.price,
                priorClose: isIsraeliEtf(holding) && quote.prior != null ? shekelQuote(quote.prior) : quote.prior,
                priceAsOf: quote.asOf,
                priceSource: quote.source,
              };
            }),
          };
        }),
      addDividend: (dividend) => set((state) => ({ dividends: [dividend, ...state.dividends] })),
      updateDividend: (dividendId, patch) =>
        set((state) => ({
          dividends: state.dividends.map((row) => (row.id === dividendId ? { ...row, ...patch } : row)),
        })),
      removeDividend: (dividendId) =>
        set((state) => ({ dividends: state.dividends.filter((row) => row.id !== dividendId) })),
      replaceYahooDividends: (holdingId, rows) =>
        set((state) => ({
          dividends: [
            ...state.dividends.filter(
              (row) =>
                !(
                  row.holdingId === holdingId &&
                  row.source === "yahoo" &&
                  rows.some((next) => next.exDate === row.exDate)
                ),
            ),
            ...rows.filter(
              (row) =>
                !state.dividends.some(
                  (existing) =>
                    existing.holdingId === holdingId &&
                    existing.exDate === row.exDate &&
                    existing.source === "manual",
                ),
            ),
          ],
        })),
      removeHolding: (holdingId) =>
        set((state) => ({
          holdings: state.holdings.filter((row) => row.id !== holdingId),
          lots: state.lots.filter((row) => row.holdingId !== holdingId),
          sales: state.sales.filter((row) => row.holdingId !== holdingId),
          dividends: state.dividends.filter((row) => row.holdingId !== holdingId),
        })),
      addDeposit: (deposit) => set((state) => ({ deposits: [deposit, ...state.deposits] })),
      updateDeposit: (depositId, patch) =>
        set((state) => ({
          deposits: state.deposits.map((row) => (row.id === depositId ? { ...row, ...patch } : row)),
        })),
      removeDeposit: (depositId) =>
        set((state) => ({ deposits: state.deposits.filter((row) => row.id !== depositId) })),
      addBenefit: (account) => set((state) => ({ benefits: [account, ...state.benefits] })),
      updateBenefit: (accountId, patch) =>
        set((state) => ({
          benefits: state.benefits.map((row) => (row.id === accountId ? { ...row, ...patch } : row)),
        })),
      removeBenefit: (accountId) =>
        set((state) => ({ benefits: state.benefits.filter((row) => row.id !== accountId) })),
      addSnapshot: (accountId, snapshot) =>
        set((state) => ({
          benefits: state.benefits.map((row) =>
            row.id === accountId
              ? {
                  ...row,
                  balance: snapshot.balance,
                  asOf: snapshot.date,
                  snapshots: [snapshot, ...row.snapshots].sort((a, b) => (a.date < b.date ? 1 : -1)),
                }
              : row,
          ),
        })),
      removeSnapshot: (accountId, snapshotId) =>
        set((state) => ({
          benefits: state.benefits.map((row) => {
            if (row.id !== accountId) return row;
            const snapshots = row.snapshots.filter((item) => item.id !== snapshotId);
            const latest = snapshots[0];
            return {
              ...row,
              snapshots,
              balance: latest?.balance ?? row.balance,
              asOf: latest?.date ?? row.asOf,
            };
          }),
        })),
      replaceSecurities: (data) =>
        set((state) => ({
          holdings: data.holdings,
          lots: data.lots,
          sales: data.sales,
          dividends: [],
          settings: data.bookName ? { ...state.settings, bookName: data.bookName } : state.settings,
        })),
      mergeSecurities: (data) =>
        set((state) => {
          const holdings = state.holdings.map((row) => ({ ...row }));
          const lots = [...state.lots];
          const sales = [...state.sales];
          const idMap = new Map<string, string>();
          for (const incoming of data.holdings) {
            const index = holdings.findIndex(
              (row) =>
                row.symbol.toLowerCase() === incoming.symbol.toLowerCase() && row.currency === incoming.currency,
            );
            if (index >= 0) {
              idMap.set(incoming.id, holdings[index].id);
              if (holdings[index].lastClose == null && incoming.lastClose != null) {
                holdings[index] = {
                  ...holdings[index],
                  lastClose: incoming.lastClose,
                  priceAsOf: incoming.priceAsOf,
                  priceSource: incoming.priceSource,
                };
              }
            } else {
              idMap.set(incoming.id, incoming.id);
              holdings.push(incoming);
            }
          }
          for (const incoming of data.lots) {
            const holdingId = idMap.get(incoming.holdingId) ?? incoming.holdingId;
            lots.push({ ...incoming, holdingId });
          }
          for (const incoming of data.sales) {
            const holdingId = idMap.get(incoming.holdingId) ?? incoming.holdingId;
            sales.push({ ...incoming, holdingId });
          }
          return { holdings, lots, sales };
        }),
      replaceBook: (data) => set({ ...data, notice: "Backup restored." }),
      resetBook: () => set({ ...cloneSeed(), notice: "Book cleared." }),
    }),
    {
      name: "cheshbon-book-v1",
      version: 4,
      migrate: (persisted, version) => {
        const saved = (persisted ?? {}) as Partial<BookData>;
        if (version >= 4 || !saved.holdings || !saved.lots) return persisted;
        const scaled = applyAgorotScale({
          holdings: saved.holdings,
          lots: saved.lots,
          sales: saved.sales ?? [],
        });
        return {
          ...saved,
          ...scaled,
          settings: saved.settings ? { ...saved.settings, agorotScaled: true } : saved.settings,
        };
      },
      partialize: (state) => ({
        holdings: state.holdings,
        lots: state.lots,
        sales: state.sales,
        dividends: state.dividends,
        deposits: state.deposits,
        benefits: state.benefits,
        settings: state.settings,
      }),
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<BookData>;
        if (!saved.holdings) return current;
        return {
          ...current,
          ...saved,
          settings: {
            ...current.settings,
            ...saved.settings,
            fxUsd: normalizeSeries(saved.settings?.fxUsd ?? current.settings.fxUsd),
            fxEur: normalizeSeries(saved.settings?.fxEur ?? current.settings.fxEur),
            fxGbp: normalizeSeries(saved.settings?.fxGbp ?? current.settings.fxGbp),
            gbpIls: saved.settings?.gbpIls && saved.settings.gbpIls > 0 ? saved.settings.gbpIls : current.settings.gbpIls,
            agorotScaled: saved.settings?.agorotScaled ?? current.settings.agorotScaled,
          },
          deposits: saved.deposits ?? [],
          benefits: (saved.benefits ?? []).map((account) => ({ ...account, availableOn: account.availableOn ?? null })),
          dividends: saved.dividends ?? [],
        };
      },
    },
  ),
);

