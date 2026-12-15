import { todayISO } from "../format.ts";
import { bookInShekels } from "./agorot.ts";
import { convertAmount, economicGain, fxFromSettings, type FxTable } from "./fx.ts";
import type {
  BenefitAccount,
  BookData,
  Compounding,
  Currency,
  Deposit,
  Lot,
  Sale,
  Settings,
} from "@/lib/portfolio/types";

const EPS = 1e-6;

export function daysBetween(from: string, to: string) {
  const ms = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`);
  return Math.max(0, Math.round(ms / 86_400_000));
}

export function soldShares(sales: Sale[], lotId: string) {
  return sales.filter((sale) => sale.lotId === lotId).reduce((sum, sale) => sum + sale.shares, 0);
}

export function openShares(lot: Lot, sales: Sale[]) {
  return Math.max(0, lot.shares - soldShares(sales, lot.id));
}

export function lotOpenCost(lot: Lot, sales: Sale[]) {
  const open = openShares(lot, sales);
  if (open <= EPS) return 0;
  const fee = lot.shares > 0 ? lot.fee * (open / lot.shares) : 0;
  return open * lot.costPerShare + fee;
}

/** The full original purchase cost of the lot, including the buy fee. */
export function lotBaseCost(lot: Lot) {
  return lot.shares * lot.costPerShare + lot.fee;
}

export function lotRealized(lot: Lot, sales: Sale[]) {
  const mine = sales.filter((sale) => sale.lotId === lot.id);
  const sold = mine.reduce((sum, sale) => sum + sale.shares, 0);
  if (sold <= EPS) return 0;
  const proceeds = mine.reduce(
    (sum, sale) => sum + sale.shares * sale.pricePerShare - sale.fee,
    0,
  );
  const buyFee = lot.shares > 0 ? lot.fee * (sold / lot.shares) : 0;
  return proceeds - (sold * lot.costPerShare + buyFee);
}

export function lotUnrealized(lot: Lot, sales: Sale[], price: number | null) {
  const open = openShares(lot, sales);
  if (open <= EPS) return 0;
  if (price == null) return null;
  const fee = lot.shares > 0 ? lot.fee * (open / lot.shares) : 0;
  return open * price - (open * lot.costPerShare + fee);
}

export function eligibleShares(lots: Lot[], sales: Sale[], holdingId: string, exDate: string) {
  let shares = 0;
  for (const lot of lots) {
    if (lot.holdingId !== holdingId) continue;
    if (lot.acquiredOn >= exDate) continue;
    const soldBefore = sales
      .filter((sale) => sale.lotId === lot.id && sale.soldOn < exDate)
      .reduce((sum, sale) => sum + sale.shares, 0);
    shares += Math.max(0, lot.shares - soldBefore);
  }
  return shares;
}

export function toIls(amount: number, currency: Currency, settings: Settings) {
  if (currency === "ILS") return amount;
  if (currency === "USD") return amount * settings.usdIls;
  if (currency === "EUR") return amount * settings.eurIls;
  if (currency === "GBP") return amount * settings.gbpIls;
  return amount;
}

export function convert(amount: number, from: Currency, to: Currency, settings: Settings) {
  if (from === to) return amount;
  const ils = toIls(amount, from, settings);
  if (to === "ILS") return ils;
  if (to === "USD") return settings.usdIls ? ils / settings.usdIls : ils;
  if (to === "EUR") return settings.eurIls ? ils / settings.eurIls : ils;
  return settings.gbpIls ? ils / settings.gbpIls : ils;
}

function compound(principal: number, from: string, to: string, apr: number, compounding: Compounding) {
  const days = daysBetween(from, to);
  if (days <= 0) return principal;
  const rate = apr / 100;
  if (compounding === "daily") return principal * (1 + rate / 365) ** days;
  if (compounding === "monthly") return principal * (1 + rate / 12) ** (days / (365 / 12));
  return principal * (1 + rate * (days / 365));
}

function endDate(deposit: Deposit, asOf: string) {
  if (deposit.maturesOn && deposit.maturesOn < asOf) return deposit.maturesOn;
  return asOf;
}

export function currentApr(deposit: Deposit, prime: number, asOf: string) {
  if (deposit.rateKind === "prime") return prime + deposit.primeMargin;
  if (deposit.rateKind === "adjusted") {
    const point = deposit.schedule
      .filter((row) => row.date <= asOf)
      .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    return point?.apr ?? deposit.apr;
  }
  return deposit.apr;
}

export function depositValue(deposit: Deposit, prime: number, asOfDate = todayISO()) {
  const asOf = deposit.closedOn && deposit.closedOn < asOfDate ? deposit.closedOn : asOfDate;
  const end = endDate(deposit, asOf);
  if (end <= deposit.openedOn) return deposit.principal;
  const factor = deposit.linkageFactor > 0 ? deposit.linkageFactor : 1;

  if (deposit.rateKind === "cpi") {
    const days = daysBetween(deposit.openedOn, end);
    const real = deposit.apr / 100;
    if (deposit.compounding === "simple" || deposit.compounding === "maturity") {
      return deposit.principal * factor * (1 + real * (days / 365));
    }
    return compound(deposit.principal * factor, deposit.openedOn, end, deposit.apr, deposit.compounding);
  }

  if (deposit.rateKind === "adjusted") {
    const points = [...deposit.schedule].sort((a, b) => (a.date < b.date ? -1 : 1));
    const segs = points.filter((point) => point.date <= end);
    if (!segs.length || segs[0].date > deposit.openedOn) segs.unshift({ date: deposit.openedOn, apr: deposit.apr });
    if (deposit.compounding === "simple" || deposit.compounding === "maturity") {
      let interest = 0;
      for (let i = 0; i < segs.length; i += 1) {
        const from = segs[i].date < deposit.openedOn ? deposit.openedOn : segs[i].date;
        const next = i + 1 < segs.length ? segs[i + 1].date : end;
        const to = next > end ? end : next;
        if (to > from) interest += deposit.principal * (segs[i].apr / 100) * (daysBetween(from, to) / 365);
      }
      return deposit.principal + interest;
    }
    let value = deposit.principal;
    for (let i = 0; i < segs.length; i += 1) {
      const from = segs[i].date < deposit.openedOn ? deposit.openedOn : segs[i].date;
      const next = i + 1 < segs.length ? segs[i + 1].date : end;
      const to = next > end ? end : next;
      if (to > from) value = compound(value, from, to, segs[i].apr, deposit.compounding);
    }
    return value;
  }

  const apr = deposit.rateKind === "prime" ? prime + deposit.primeMargin : deposit.apr;
  return compound(deposit.principal, deposit.openedOn, end, apr, deposit.compounding);
}

export function benefitBalance(account: BenefitAccount) {
  return account.balance;
}

export type Sleeve = {
  id: string;
  label: string;
  value: number;
};

export type Summary = {
  display: Currency;
  netWorth: number;
  marketValue: number;
  marketCost: number;
  unrealized: number;
  /** Investment sale gains plus redeemed deposit gains. */
  realized: number;
  realizedSales: number;
  realizedDeposits: number;
  dividends: number;
  dividends12m: number;
  depositValue: number;
  depositPrincipal: number;
  depositInterest: number;
  pension: number;
  hishtalmut: number;
  liquid: number;
  sleeves: Sleeve[];
  missingPrices: number;
  openLines: number;
};

export function saleRealized(lot: Lot, sale: Sale) {
  const buyFee = lot.shares > 0 ? lot.fee * (sale.shares / lot.shares) : 0;
  return sale.shares * (sale.pricePerShare - lot.costPerShare) - sale.fee - buyFee;
}

export function saleEconomic(lot: Lot, sale: Sale, native: Currency, display: Currency, fx: FxTable) {
  const buyFee = lot.shares > 0 ? lot.fee * (sale.shares / lot.shares) : 0;
  const costNative = sale.shares * lot.costPerShare + buyFee;
  const proceeds = sale.shares * sale.pricePerShare - sale.fee;
  return economicGain(costNative, proceeds, native, display, lot.acquiredOn, sale.soldOn || "spot", fx);
}

export function lotRealizedEconomic(lot: Lot, sales: Sale[], native: Currency, display: Currency, fx: FxTable) {
  let sum = 0;
  for (const sale of sales) {
    if (sale.lotId !== lot.id) continue;
    sum += saleEconomic(lot, sale, native, display, fx);
  }
  return sum;
}

export function lotUnrealizedEconomic(
  lot: Lot,
  sales: Sale[],
  price: number | null,
  native: Currency,
  display: Currency,
  fx: FxTable,
) {
  const open = openShares(lot, sales);
  if (open <= EPS) return 0;
  if (price == null) return null;
  const fee = lot.shares > 0 ? lot.fee * (open / lot.shares) : 0;
  return economicGain(open * lot.costPerShare + fee, open * price, native, display, lot.acquiredOn, "spot", fx);
}

export function summarize(book: BookData, asOf = todayISO()): Summary {
  book = bookInShekels(book);
  const { settings } = book;
  const display = settings.displayCurrency;
  const fx = fxFromSettings(settings);
  const inDisplay = (amount: number, currency: Currency) => convertAmount(amount, currency, display, "spot", fx);

  let marketValue = 0;
  let marketCost = 0;
  let unrealized = 0;
  let realized = 0;
  let missingPrices = 0;
  let openLines = 0;
  const sleeveNative = {
    equity: 0,
    bond: 0,
    fund: 0,
    cash: 0,
  };

  for (const holding of book.holdings) {
    const lots = book.lots.filter((lot) => lot.holdingId === holding.id);
    let open = 0;
    let valueSpot = 0;
    let costHist = 0;
    let gain = 0;
    let priced = true;
    for (const lot of lots) {
      const shares = openShares(lot, book.sales);
      realized += lotRealizedEconomic(lot, book.sales, holding.currency, display, fx);
      if (shares <= EPS) continue;
      open += shares;
      if (holding.lastClose == null) {
        priced = false;
        continue;
      }
      const fee = lot.shares > 0 ? lot.fee * (shares / lot.shares) : 0;
      const costNative = shares * lot.costPerShare + fee;
      const valueNative = shares * holding.lastClose;
      const costDisplay = convertAmount(costNative, holding.currency, display, lot.acquiredOn, fx);
      const valueDisplay = inDisplay(valueNative, holding.currency);
      costHist += costDisplay;
      valueSpot += valueDisplay;
      gain += valueDisplay - costDisplay;
    }
    if (open <= EPS) continue;
    openLines += 1;
    if (!priced) {
      missingPrices += 1;
      continue;
    }
    marketValue += valueSpot;
    marketCost += costHist;
    unrealized += gain;
    if (holding.assetClass === "bond") sleeveNative.bond += valueSpot;
    else if (holding.assetClass === "money_market") sleeveNative.cash += valueSpot;
    else if (holding.assetClass === "fund") sleeveNative.fund += valueSpot;
    else sleeveNative.equity += valueSpot;
  }

  let cashValue = 0;
  let cashPrincipal = 0;
  let realizedDeposits = 0;
  for (const deposit of book.deposits) {
    if (deposit.closedOn && deposit.closedOn <= asOf) {
      // Redeemed: out of net worth, but its gain is realized. Same rule as sales:
      // principal at the open-date rate, value at the redeem-date rate.
      realizedDeposits += economicGain(
        deposit.principal,
        depositValue(deposit, settings.primeRate, asOf),
        deposit.currency,
        display,
        deposit.openedOn,
        deposit.closedOn,
        fx,
      );
      continue;
    }
    const value = depositValue(deposit, settings.primeRate, asOf);
    cashValue += inDisplay(value, deposit.currency);
    cashPrincipal += convertAmount(deposit.principal, deposit.currency, display, deposit.openedOn, fx);
  }

  let pension = 0;
  let hishtalmut = 0;
  let liquidHishtalmut = 0;
  for (const account of book.benefits) {
    const value = inDisplay(account.balance, account.currency);
    if (account.kind === "pension") pension += value;
    else {
      hishtalmut += value;
      if (account.availableOn && account.availableOn <= asOf) liquidHishtalmut += value;
    }
  }

  const yearAgo = shiftDays(asOf, -365);
  let dividends = 0;
  let dividends12m = 0;
  for (const dividend of book.dividends) {
    const gross = dividend.perShare * dividend.shares;
    const when = dividend.payDate || dividend.exDate;
    const converted = convertAmount(gross, dividend.currency, display, when, fx);
    dividends += converted;
    if (dividend.exDate >= yearAgo) dividends12m += converted;
  }

  const sleeves: Sleeve[] = [
    { id: "equity", label: "Stocks & ETFs", value: sleeveNative.equity },
    { id: "bond", label: "Bonds", value: sleeveNative.bond },
    { id: "fund", label: "Funds", value: sleeveNative.fund },
    { id: "cash", label: "Money market", value: sleeveNative.cash },
    { id: "deposits", label: "Bank deposits", value: cashValue },
    { id: "pension", label: "Pension", value: pension },
    { id: "hishtalmut", label: "Keren Hishtalmut", value: hishtalmut },
  ].filter((sleeve) => Math.abs(sleeve.value) > 0.5);

  return {
    display,
    netWorth: marketValue + cashValue + pension + hishtalmut,
    marketValue,
    marketCost,
    unrealized,
    realized: realized + realizedDeposits,
    realizedSales: realized,
    realizedDeposits,
    dividends,
    dividends12m,
    depositValue: cashValue,
    depositPrincipal: cashPrincipal,
    depositInterest: cashValue - cashPrincipal,
    pension,
    hishtalmut,
    liquid: marketValue + cashValue + liquidHishtalmut,
    sleeves,
    missingPrices,
    openLines,
  };
}

function shiftDays(iso: string, days: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function holdingStats(book: BookData, holdingId: string) {
  book = bookInShekels(book);
  const holding = book.holdings.find((row) => row.id === holdingId);
  if (!holding) return null;
  const display = book.settings.displayCurrency;
  const fx = fxFromSettings(book.settings);
  const lots = book.lots.filter((lot) => lot.holdingId === holdingId);
  let shares = 0;
  let cost = 0;
  let unrealized = 0;
  let realized = 0;
  let realizedDisplay = 0;
  let costDisplay = 0;
  let unrealizedDisplay = 0;
  let baseCostDisplay = 0;
  let unknown = false;
  for (const lot of lots) {
    const open = openShares(lot, book.sales);
    realized += lotRealized(lot, book.sales);
    realizedDisplay += lotRealizedEconomic(lot, book.sales, holding.currency, display, fx);
    baseCostDisplay += convertAmount(lotBaseCost(lot), holding.currency, display, lot.acquiredOn, fx);
    if (open <= EPS) continue;
    shares += open;
    cost += lotOpenCost(lot, book.sales);
    const gain = lotUnrealized(lot, book.sales, holding.lastClose);
    const gainDisplay = lotUnrealizedEconomic(lot, book.sales, holding.lastClose, holding.currency, display, fx);
    if (gain == null || gainDisplay == null) unknown = true;
    else {
      unrealized += gain;
      unrealizedDisplay += gainDisplay;
      const fee = lot.shares > 0 ? lot.fee * (open / lot.shares) : 0;
      costDisplay += convertAmount(open * lot.costPerShare + fee, holding.currency, display, lot.acquiredOn, fx);
    }
  }
  const value = unknown || holding.lastClose == null ? null : cost + unrealized;
  const valueDisplay =
    unknown || holding.lastClose == null ? null : costDisplay + unrealizedDisplay;
  return {
    holding,
    lots,
    shares,
    cost,
    unrealized: unknown ? null : unrealized,
    realized,
    value,
    costDisplay,
    unrealizedDisplay: unknown ? null : unrealizedDisplay,
    realizedDisplay,
    valueDisplay,
    baseCostDisplay,
  };
}
