import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { stalePriceNote } from "./stale.ts";
import type { Holding } from "./types.ts";

const base: Holding = {
  id: "h1",
  symbol: "VT",
  name: "VT",
  exchange: "ARCA",
  currency: "USD",
  assetClass: "etf",
  quoteSymbol: "VT",
  lastClose: 100,
  priorClose: 99,
  priceAsOf: "2026-11-30",
  priceSource: "yahoo",
};

describe("stale price note", () => {
  it("is quiet for a fresh close", () => {
    assert.equal(stalePriceNote(base, [], "2026-12-01"), null);
  });
  it("allows a weekend", () => {
    assert.equal(stalePriceNote({ ...base, priceAsOf: "2026-11-27" }, [], "2026-11-30"), null);
  });
  it("flags an old close", () => {
    assert.equal(stalePriceNote({ ...base, priceAsOf: "2026-11-20" }, [], "2026-12-01"), "Stale price, 11 days old");
  });
  it("flags a failed refresh", () => {
    assert.match(stalePriceNote(base, ["h1"], "2026-12-01") ?? "", /Refresh failed/);
  });
  it("flags an unknown date and ignores holdings with no close", () => {
    assert.match(stalePriceNote({ ...base, priceAsOf: null }, [], "2026-12-01") ?? "", /unknown/);
    assert.equal(stalePriceNote({ ...base, lastClose: null }, [], "2026-12-01"), null);
  });
});
