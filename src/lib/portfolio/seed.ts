import type { BookData } from "@/lib/portfolio/types";

export const seedBook: BookData = {
  settings: {
    bookName: "Cheshbon",
    displayCurrency: "ILS",
    primeRate: 4.75,
    usdIls: 3.32,
    eurIls: 3.62,
    gbpIls: 4.2,
    fxUsd: [],
    fxEur: [],
    fxGbp: [],
    fxAsOf: null,
    agorotScaled: true,
  },
  holdings: [],
  lots: [],
  sales: [],
  dividends: [],
  deposits: [],
  benefits: [],
};

export function cloneSeed(): BookData {
  return structuredClone(seedBook);
}
