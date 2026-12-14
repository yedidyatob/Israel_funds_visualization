/** Daily shekels per 1 foreign unit, oldest first: [YYYY-MM-DD, rate]. */
export type FxSeries = Array<[string, number]>;

export type Currency = "ILS" | "USD" | "EUR" | "GBP";

export type Exchange = "TASE" | "NYSE" | "NASDAQ" | "ARCA" | "LSE" | "OTHER";

export type AssetClass = "stock" | "etf" | "bond" | "fund" | "money_market" | "other";

export type MarketPriceSource = "yahoo" | "bizportal" | "themarker";
export type PriceSource = MarketPriceSource | "manual" | "import";

export type Holding = {
  id: string;
  symbol: string;
  name: string;
  exchange: Exchange;
  currency: Currency;
  assetClass: AssetClass;
  quoteSymbol: string;
  lastClose: number | null;
  priorClose: number | null;
  priceAsOf: string | null;
  priceSource: PriceSource | null;
};

export type Lot = {
  id: string;
  holdingId: string;
  acquiredOn: string;
  shares: number;
  costPerShare: number;
  fee: number;
};

export type Sale = {
  id: string;
  lotId: string;
  holdingId: string;
  soldOn: string;
  shares: number;
  pricePerShare: number;
  fee: number;
};

export type Dividend = {
  id: string;
  holdingId: string;
  exDate: string;
  payDate: string;
  perShare: number;
  shares: number;
  currency: Currency;
  tax: number;
  source: "manual" | "yahoo";
  /** Ex-date this row was imported with. Kept after an edit so a refresh cannot re-create it. */
  importKey?: string;
};

export type RateKind = "fixed" | "prime" | "cpi" | "adjusted";

export type Compounding = "simple" | "monthly" | "daily" | "maturity";

export type RatePoint = {
  date: string;
  apr: number;
};

export type Deposit = {
  id: string;
  bank: string;
  name: string;
  currency: Currency;
  principal: number;
  openedOn: string;
  maturesOn: string | null;
  rateKind: RateKind;
  apr: number;
  primeMargin: number;
  linkageFactor: number;
  compounding: Compounding;
  schedule: RatePoint[];
  notes: string;
  /** Date the money was taken out. Closed deposits leave net worth but keep their history. */
  closedOn?: string | null;
};

export type BenefitKind = "pension" | "hishtalmut";

export type Snapshot = {
  id: string;
  date: string;
  balance: number;
  contribution: number;
  note: string;
};

export type BenefitAccount = {
  id: string;
  kind: BenefitKind;
  provider: string;
  planName: string;
  policyNumber: string;
  currency: Currency;
  balance: number;
  asOf: string;
  mgmtFeeDeposit: number | null;
  mgmtFeeBalance: number | null;
  monthlyContribution: number | null;
  sourceNote: string;
  /** Keren hishtalmut only. Empty means not counted as liquid. */
  availableOn: string | null;
  snapshots: Snapshot[];
};

export type Settings = {
  bookName: string;
  displayCurrency: Currency;
  primeRate: number;
  usdIls: number;
  eurIls: number;
  gbpIls: number;
  /** Shekels per dollar on past dates, from the Bank of Israel. */
  fxUsd: FxSeries;
  /** Shekels per euro on past dates, from the Bank of Israel. */
  fxEur: FxSeries;
  /** Shekels per pound on past dates, from the Bank of Israel. */
  fxGbp: FxSeries;
  fxAsOf: string | null;
  /** Israeli ETF lots already converted from agorot to shekels. */
  agorotScaled: boolean;
};

export type BookData = {
  holdings: Holding[];
  lots: Lot[];
  sales: Sale[];
  dividends: Dividend[];
  deposits: Deposit[];
  benefits: BenefitAccount[];
  settings: Settings;
};
