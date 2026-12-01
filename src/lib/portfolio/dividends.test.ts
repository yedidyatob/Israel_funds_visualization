import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mergeYahooDividends } from "./dividends.ts";
import type { Dividend } from "./types.ts";

const imported = (id: string, exDate: string): Dividend => ({
  id,
  holdingId: "h1",
  exDate,
  payDate: exDate,
  perShare: 0.5,
  shares: 10,
  currency: "USD",
  tax: 0,
  source: "yahoo",
});
const feed = () => [imported("n1", "2026-03-20"), imported("n2", "2026-06-18")];

describe("dividend import after edits", () => {
  it("first import adds every distinct dividend", () => {
    const rows = mergeYahooDividends([], "h1", feed());
    assert.deepEqual(rows.map((r) => r.exDate), ["2026-03-20", "2026-06-18"]);
  });
  it("repeat import does not duplicate", () => {
    const once = mergeYahooDividends([], "h1", feed());
    const twice = mergeYahooDividends(once, "h1", feed());
    assert.equal(twice.length, 2);
  });
  it("keeps a tax-only edit and does not re-import it", () => {
    const once = mergeYahooDividends([], "h1", feed());
    const edited = once.map((r) => (r.exDate === "2026-03-20" ? { ...r, tax: 1.25, source: "manual" as const, importKey: "2026-03-20" } : r));
    const again = mergeYahooDividends(edited, "h1", feed());
    assert.equal(again.length, 2);
    assert.equal(again.find((r) => r.exDate === "2026-03-20")?.tax, 1.25);
  });
  it("keeps an ex-date edit and does not recreate the original date", () => {
    const once = mergeYahooDividends([], "h1", feed());
    const edited = once.map((r) =>
      r.exDate === "2026-03-20" ? { ...r, exDate: "2026-03-23", source: "manual" as const, importKey: "2026-03-20" } : r,
    );
    const again = mergeYahooDividends(edited, "h1", feed());
    assert.deepEqual(again.map((r) => r.exDate).sort(), ["2026-03-23", "2026-06-18"]);
  });
  it("still imports new distinct dividends after an edit", () => {
    const once = mergeYahooDividends([], "h1", feed());
    const edited = once.map((r) => (r.exDate === "2026-03-20" ? { ...r, source: "manual" as const, importKey: "2026-03-20" } : r));
    const again = mergeYahooDividends(edited, "h1", [...feed(), imported("n3", "2026-09-17")]);
    assert.equal(again.length, 3);
    assert.ok(again.some((r) => r.exDate === "2026-09-17"));
  });
  it("does not touch other holdings", () => {
    const other = { ...imported("o1", "2026-03-20"), holdingId: "h2" };
    const rows = mergeYahooDividends([other], "h1", feed());
    assert.equal(rows.length, 3);
  });
});

describe("dividend totals are gross", () => {
  it("counts gross in the 12m total whatever tax is recorded", async () => {
    const { summarize } = await import("./calc.ts");
    const mk = (tax: number) => ({
      holdings: [],
      lots: [],
      sales: [],
      dividends: [
        { id: "d", holdingId: "h", exDate: "2026-10-01", payDate: "", perShare: 2, shares: 50, currency: "ILS" as const, tax, source: "manual" as const },
      ],
      deposits: [],
      benefits: [],
      settings: {
        bookName: "t", displayCurrency: "ILS" as const, primeRate: 6, usdIls: 4, eurIls: 4, gbpIls: 4,
        fxUsd: [], fxEur: [], fxGbp: [], fxAsOf: null, agorotScaled: true,
      },
    });
    assert.equal(summarize(mk(0) as never, "2026-12-01").dividends12m, 100);
    assert.equal(summarize(mk(25) as never, "2026-12-01").dividends12m, 100);
  });
});
