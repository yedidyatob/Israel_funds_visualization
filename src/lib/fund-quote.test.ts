import assert from "node:assert/strict";
import { test } from "node:test";
import { parseFundQuote } from "./fund-quote.ts";

const securityId = "9999999";
const today = "2026-02-18";
const timestamp = Date.UTC(2026, 1, 17);
function html(overrides: Record<string, unknown> = {}) {
  const data = {
    query: { assetId: securityId, section: "mtf" },
    props: {
      apolloState: {
        ROOT_QUERY: {
          [`assets(${JSON.stringify({ ids: securityId })})`]: [{ id: "asset" }],
          [`assets(${JSON.stringify({ ids: [securityId] })})`]: [{ id: "detail" }],
        },
        asset: { assetNumber: securityId, type: "mtf", name: "Synthetic fund", lastTradeTime: timestamp, value: 900 },
        $detail: { mainCurrency: "שקל", lastTradeTime: timestamp, redemptionPrice: 150.25, ...overrides },
      },
    },
  };
  return `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`;
}

test("fund quotes use redemption in shekels and the provider's actual date", () => {
  assert.deepEqual(parseFundQuote(html(), securityId, today), {
    price: 1.5025, asOf: "2026-02-17", name: "Synthetic fund",
  });
  assert.equal(parseFundQuote(html({ redemptionPrice: 43.25 }), securityId, today)?.price, 0.4325);
  assert.equal(parseFundQuote(html({ redemptionPrice: 5600 }), securityId, today)?.price, 56);
});

test("fund quotes reject mismatched identity, currency, price and date", () => {
  for (const invalid of [
    parseFundQuote(html(), "1111111", today),
    parseFundQuote(html(), securityId, "2026-02-16"),
    parseFundQuote(html({ mainCurrency: "USD" }), securityId, today),
    parseFundQuote(html({ redemptionPrice: null }), securityId, today),
    parseFundQuote(html({ lastTradeTime: timestamp - 86400000 }), securityId, today),
    parseFundQuote("<!doctype html><title>Unavailable</title>", securityId, today),
  ]) assert.equal(invalid, null);
});
