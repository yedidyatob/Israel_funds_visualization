import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyAgorotScale } from "./agorot.ts";
import type { BookData } from "./types.ts";

const book = {
  holdings: [
    {
      id: "etf",
      symbol: "5113345",
      name: "KTF",
      exchange: "TASE",
      currency: "ILS",
      assetClass: "etf",
      quoteSymbol: "",
      lastClose: 373.57,
      priorClose: 370,
      priceAsOf: null,
      priceSource: "import",
    },
    {
      id: "cash",
      symbol: "5135926",
      name: "כספית",
      exchange: "TASE",
      currency: "ILS",
      assetClass: "money_market",
      quoteSymbol: "",
      lastClose: 1184.74,
      priorClose: null,
      priceAsOf: null,
      priceSource: "import",
    },
  ],
  lots: [
    { id: "l1", holdingId: "etf", acquiredOn: "2022-02-27", shares: 100, costPerShare: 132.52, fee: 0 },
    { id: "l2", holdingId: "cash", acquiredOn: "2024-04-15", shares: 10, costPerShare: 1063.31, fee: 0 },
  ],
  sales: [
    {
      id: "s1",
      lotId: "l1",
      holdingId: "etf",
      soldOn: "2025-01-29",
      shares: 100,
      pricePerShare: 248.98,
      fee: 0,
    },
  ],
} as Pick<BookData, "holdings" | "lots" | "sales">;

describe("Israeli ETF agorot", () => {
  it("turns fund prices into shekels, including the cash fund", () => {
    const scaled = applyAgorotScale(book);
    assert.equal(scaled.holdings[0].lastClose, 3.7357);
    assert.equal(scaled.holdings[0].priorClose, 3.7);
    assert.ok(Math.abs(scaled.lots[0].costPerShare - 1.3252) < 1e-9);
    assert.ok(Math.abs(scaled.sales[0].pricePerShare - 2.4898) < 1e-9);
    assert.equal(scaled.holdings[1].lastClose, 11.8474);
    assert.equal(scaled.lots[1].costPerShare, 10.6331);
  });

  it("does not divide a price that is already in shekels", () => {
    const once = applyAgorotScale(book);
    const twice = applyAgorotScale(once);
    assert.equal(twice.holdings[0].lastClose, once.holdings[0].lastClose);
    assert.equal(twice.lots[0].costPerShare, once.lots[0].costPerShare);
    const mixed = applyAgorotScale({
      ...book,
      holdings: [{ ...book.holdings[0], lastClose: 373.57 }],
      lots: [{ ...book.lots[0], costPerShare: 1.3252 }],
    });
    assert.equal(mixed.holdings[0].lastClose, 3.7357);
    assert.equal(mixed.lots[0].costPerShare, 1.3252);
  });
});
