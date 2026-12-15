import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { depositValue, holdingStats, lotBaseCost, lotOpenCost, summarize } from "./calc.ts";
import type { BookData, Deposit, Lot, Sale } from "./types.ts";

const dep = (over: Partial<Deposit>): Deposit => ({
  id: "d",
  bank: "B",
  name: "D",
  currency: "ILS",
  principal: 10000,
  openedOn: "2026-01-01",
  maturesOn: null,
  rateKind: "fixed",
  apr: 5,
  primeMargin: 0,
  linkageFactor: 1,
  compounding: "simple",
  schedule: [],
  notes: "",
  closedOn: null,
  ...over,
});

const book = (deposits: Deposit[]): BookData => ({
  holdings: [
    { id: "h", symbol: "X", name: "X", exchange: "TASE", currency: "ILS", assetClass: "etf", quoteSymbol: "X", lastClose: 12, priorClose: 12, priceAsOf: "2026-12-01", priceSource: "yahoo" },
  ],
  lots: [{ id: "l", holdingId: "h", acquiredOn: "2026-02-01", shares: 100, costPerShare: 10, fee: 0 }],
  sales: [{ id: "s", lotId: "l", holdingId: "h", soldOn: "2026-06-01", shares: 40, pricePerShare: 11, fee: 0 }],
  dividends: [],
  deposits,
  benefits: [],
  settings: {
    bookName: "t", displayCurrency: "ILS", primeRate: 6, usdIls: 4, eurIls: 4, gbpIls: 4,
    fxUsd: [["2026-01-01", 3], ["2026-09-01", 4]], fxEur: [], fxGbp: [], fxAsOf: null, agorotScaled: true,
  },
});

const asOf = "2026-12-01";

describe("realized gains with redeemed deposits", () => {
  it("adds redeemed deposit gain to sale gains and keeps the parts", () => {
    const closed = dep({ id: "c", closedOn: "2026-07-01" });
    const gain = depositValue(closed, 6, asOf) - closed.principal;
    const s = summarize(book([closed]), asOf);
    assert.ok(gain > 0);
    assert.equal(s.realizedSales, 40); // 40 * (11 - 10)
    assert.ok(Math.abs(s.realizedDeposits - gain) < 1e-6);
    assert.ok(Math.abs(s.realized - (40 + gain)) < 1e-6);
  });
  it("does not double count: active deposits stay in deposit gain, closed ones leave it", () => {
    const open = dep({ id: "o" });
    const closed = dep({ id: "c", closedOn: "2026-07-01" });
    const s = summarize(book([open, closed]), asOf);
    const openGain = depositValue(open, 6, asOf) - open.principal;
    const closedGain = depositValue(closed, 6, asOf) - closed.principal;
    assert.ok(Math.abs(s.depositInterest - openGain) < 1e-6);
    assert.ok(Math.abs(s.realizedDeposits - closedGain) < 1e-6);
    assert.ok(Math.abs(s.depositValue - depositValue(open, 6, asOf)) < 1e-6);
    // net worth holds the open deposit and the open shares only
    assert.ok(Math.abs(s.netWorth - (60 * 12 + depositValue(open, 6, asOf))) < 1e-6);
  });
  it("reopening moves the gain back out of realized", () => {
    const s = summarize(book([dep({ id: "c", closedOn: null })]), asOf);
    assert.equal(s.realizedDeposits, 0);
    assert.equal(s.realized, 40);
  });
  it("a redeem date in the future is not realized yet", () => {
    const s = summarize(book([dep({ id: "c", closedOn: "2027-01-01" })]), asOf);
    assert.equal(s.realizedDeposits, 0);
    assert.ok(s.depositValue > 10000);
  });
  it("a USD deposit uses the open-date rate for principal and the redeem-date rate for value", () => {
    const usd = dep({ id: "u", currency: "USD", principal: 1000, apr: 0, closedOn: "2026-10-01" });
    const s = summarize(book([usd]), asOf);
    assert.ok(Math.abs(s.realizedDeposits - (1000 * 4 - 1000 * 3)) < 1e-6);
  });
});

describe("lot base cost", () => {
  const lot: Lot = { id: "l", holdingId: "h", acquiredOn: "2026-02-01", shares: 100, costPerShare: 10, fee: 5 };
  it("is the full original purchase cost including the buy fee", () => {
    assert.equal(lotBaseCost(lot), 100 * 10 + 5);
  });
  it("stays the full cost when the lot is fully sold, while open cost drops to zero", () => {
    const sales: Sale[] = [
      { id: "s", lotId: "l", holdingId: "h", soldOn: "2026-06-01", shares: 100, pricePerShare: 12, fee: 3 },
    ];
    assert.equal(lotOpenCost(lot, sales), 0);
    assert.equal(lotBaseCost(lot), 1005);
  });
  it("holdingStats reports baseCostDisplay across open and closed lots", () => {
    const b = book([]);
    b.lots = [
      { id: "l1", holdingId: "h", acquiredOn: "2026-02-01", shares: 100, costPerShare: 10, fee: 0 },
      { id: "l2", holdingId: "h", acquiredOn: "2026-03-01", shares: 50, costPerShare: 8, fee: 4 },
    ];
    b.sales = [
      { id: "s1", lotId: "l1", holdingId: "h", soldOn: "2026-06-01", shares: 40, pricePerShare: 11, fee: 0 },
      { id: "s2", lotId: "l2", holdingId: "h", soldOn: "2026-07-01", shares: 50, pricePerShare: 9, fee: 0 },
    ];
    const stats = holdingStats(b, "h");
    assert.ok(stats);
    assert.equal(stats.baseCostDisplay, 1000 + 404); // ILS book: no conversion
    assert.ok(stats.shares > 0); // l1 still open
  });
  it("baseCostDisplay converts at the acquisition-date rate, not today's", () => {
    const b = book([]);
    b.holdings = [
      { id: "h", symbol: "U", name: "U", exchange: "NYSE", currency: "USD", assetClass: "stock", quoteSymbol: "U", lastClose: 12, priorClose: 12, priceAsOf: "2026-12-01", priceSource: "yahoo" },
    ];
    b.lots = [{ id: "l", holdingId: "h", acquiredOn: "2026-02-01", shares: 10, costPerShare: 100, fee: 0 }];
    b.sales = [{ id: "s", lotId: "l", holdingId: "h", soldOn: "2026-06-01", shares: 10, pricePerShare: 110, fee: 0 }];
    const stats = holdingStats(b, "h");
    assert.ok(stats);
    // fxUsd history: 3 ILS/USD from 2026-01-01, 4 from 2026-09-01; spot is 4.
    assert.equal(stats.baseCostDisplay, 1000 * 3);
  });
});
