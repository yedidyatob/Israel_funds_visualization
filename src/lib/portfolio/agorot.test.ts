import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyAgorotScale } from "./agorot.ts";
import type { BookData } from "./types.ts";

const book = {
  holdings: [
    {
      id: "etf",
      symbol: "1234567",
      name: "ETF demo",
      exchange: "TASE",
      currency: "ILS",
      assetClass: "etf",
      quoteSymbol: "",
      lastClose: 400,
      priorClose: 390,
      priceAsOf: null,
      priceSource: "import",
    },
    {
      id: "cash",
      symbol: "7654321",
      name: "כספית",
      exchange: "TASE",
      currency: "ILS",
      assetClass: "money_market",
      quoteSymbol: "",
      lastClose: 1000,
      priorClose: null,
      priceAsOf: null,
      priceSource: "import",
    },
  ],
  lots: [
    { id: "l1", holdingId: "etf", acquiredOn: "2020-01-01", shares: 100, costPerShare: 250, fee: 0 },
    { id: "l2", holdingId: "cash", acquiredOn: "2021-01-01", shares: 10, costPerShare: 1100, fee: 0 },
  ],
  sales: [
    {
      id: "s1",
      lotId: "l1",
      holdingId: "etf",
      soldOn: "2022-01-01",
      shares: 100,
      pricePerShare: 300,
      fee: 0,
    },
  ],
} as Pick<BookData, "holdings" | "lots" | "sales">;

describe("Israeli ETF agorot", () => {
  it("turns fund prices into shekels, including the cash fund", () => {
    const scaled = applyAgorotScale(book);
    assert.equal(scaled.holdings[0].lastClose, 4);
    assert.equal(scaled.holdings[0].priorClose, 3.9);
    assert.ok(Math.abs(scaled.lots[0].costPerShare - 2.5) < 1e-9);
    assert.ok(Math.abs(scaled.sales[0].pricePerShare - 3) < 1e-9);
    assert.equal(scaled.holdings[1].lastClose, 10);
    assert.equal(scaled.lots[1].costPerShare, 11);
  });

  it("does not divide a price that is already in shekels", () => {
    const once = applyAgorotScale(book);
    const twice = applyAgorotScale(once);
    assert.equal(twice.holdings[0].lastClose, once.holdings[0].lastClose);
    assert.equal(twice.lots[0].costPerShare, once.lots[0].costPerShare);
    const mixed = applyAgorotScale({
      ...book,
      holdings: [{ ...book.holdings[0], lastClose: 400 }],
      lots: [{ ...book.lots[0], costPerShare: 2.5 }],
    });
    assert.equal(mixed.holdings[0].lastClose, 4);
    assert.equal(mixed.lots[0].costPerShare, 2.5);
  });
});
