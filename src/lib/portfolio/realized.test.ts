import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { depositValue, summarize } from "./calc.ts";
import type { BookData, Deposit } from "./types.ts";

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
