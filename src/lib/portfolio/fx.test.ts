import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  convertAmount,
  economicGain,
  foreignGainsUseSpot,
  normalizeSeries,
  rateOnOrBefore,
  type FxTable,
} from "./fx.ts";

const fx: FxTable = {
  spotUsd: 3.7,
  spotEur: 4,
  spotGbp: 4.8,
  usd: [
    ["2020-01-02", 3.5],
    ["2024-01-15", 3.2],
    ["2024-06-03", 3.7],
  ],
  eur: [["2020-01-02", 4.2]],
  gbp: [["2020-01-02", 4.6]],
};

describe("exchange rate on the trade date", () => {
  it("uses the last rate on or before the date, including weekends", () => {
    assert.equal(rateOnOrBefore(fx.usd, "2020-01-02"), 3.5);
    assert.equal(rateOnOrBefore(fx.usd, "2020-01-04"), 3.5);
    assert.equal(rateOnOrBefore(fx.usd, "2024-06-03"), 3.7);
    assert.equal(rateOnOrBefore(fx.usd, "2030-01-01"), 3.7);
    assert.equal(rateOnOrBefore(fx.usd, "2010-01-01"), 3.5);
  });

  it("keeps a dollar gain from being translated at today's shekel rate", () => {
    const cost = 100;
    const value = 110;
    const actual = economicGain(cost, value, "USD", "ILS", "2020-01-02", "spot", fx);
    const translated = (value - cost) * fx.spotUsd;
    assert.equal(actual, 110 * 3.7 - 100 * 3.5);
    assert.equal(actual, 57);
    assert.notEqual(actual, translated);
  });

  it("keeps an Israeli gain from being translated at today's dollar rate", () => {
    const actual = economicGain(100, 110, "ILS", "USD", "2020-01-02", "spot", fx);
    const translated = (110 - 100) / fx.spotUsd;
    assert.ok(Math.abs(actual - (110 / 3.7 - 100 / 3.5)) < 1e-9);
    assert.ok(Math.abs(actual - translated) > 0.5);
  });

  it("uses the sell-date rate for proceeds and the buy-date rate for cost", () => {
    const actual = economicGain(100, 110, "USD", "ILS", "2020-01-02", "2024-01-15", fx);
    assert.equal(actual, 110 * 3.2 - 100 * 3.5);
  });

  it("leaves a gain in the security's own currency untouched", () => {
    assert.equal(economicGain(100, 80, "ILS", "ILS", "2020-01-02", "spot", fx), -20);
    assert.equal(economicGain(100, 110, "USD", "USD", "2020-01-02", "spot", fx), 10);
  });

  it("falls back to today's rate when no history is saved", () => {
    const bare: FxTable = { spotUsd: 3.7, spotEur: 4, spotGbp: 4.8, usd: [], eur: [], gbp: [] };
    assert.equal(economicGain(100, 110, "USD", "ILS", "2020-01-02", "spot", bare), 37);
    assert.equal(foreignGainsUseSpot(["USD"], "ILS", bare), true);
    assert.equal(foreignGainsUseSpot(["USD"], "USD", bare), false);
    assert.equal(foreignGainsUseSpot(["ILS"], "ILS", fx), false);
  });

  it("normalizes unsorted and duplicate days", () => {
    assert.deepEqual(
      normalizeSeries([
        { date: "2024-02-01", rate: 3.33339 },
        ["2020-01-02", 3.5],
        ["2024-02-01", 0],
        ["bad", 3],
      ]),
      [
        ["2020-01-02", 3.5],
        ["2024-02-01", 3.3334],
      ],
    );
    assert.equal(convertAmount(2, "EUR", "USD", "2020-01-02", fx), (2 * 4.2) / 3.5);
  });
});
