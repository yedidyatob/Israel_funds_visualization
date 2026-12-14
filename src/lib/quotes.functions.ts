import { createServerFn } from "@tanstack/react-start";
import { roundQuote } from "@/lib/format";
import { parseFundQuote } from "@/lib/fund-quote";
import { normalizeSeries } from "@/lib/portfolio/fx";
import type { AssetClass, Currency, Exchange, FxSeries, MarketPriceSource } from "@/lib/portfolio/types";
import { isIsraeliEtf, shekelQuote } from "@/lib/portfolio/agorot";
import { assetOf } from "@/lib/portfolio/transfer";

export type QuoteRequest = {
  holdingId: string;
  symbol: string;
  exchange: Exchange;
  quoteSymbol: string;
  currency: Currency;
  assetClass: AssetClass;
  name: string;
};

export type QuoteResponse = {
  holdingId: string;
  ok: boolean;
  price: number | null;
  prior: number | null;
  asOf: string | null;
  source: MarketPriceSource | null;
  name: string | null;
  exchange?: Exchange;
  currency?: Currency;
  quoteSymbol?: string;
  error?: string;
};

type YahooBar = {
  price: number;
  prior: number | null;
  asOf: string;
  currency: string;
  name: string | null;
};

const UA = "Mozilla/5.0 (compatible; Cheshbon/1.0; +https://cheshbon.local)";

function dayInZone(timeZone: string, date: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function yahooSymbol(item: QuoteRequest) {
  const explicit = item.quoteSymbol.trim();
  if (explicit) return explicit;
  const symbol = item.symbol.trim();
  if (!symbol || /^\d+$/.test(symbol)) return null;
  if (symbol.includes(".")) return symbol;
  if (item.exchange === "TASE") return `${symbol}.TA`;
  if (item.exchange === "LSE") return `${symbol}.L`;
  return symbol;
}

async function yahooChart(symbol: string, range: string, events = false): Promise<YahooBar | null> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=${range}${events ? "&events=div" : ""}`;
  const response = await fetch(url, {
    headers: { "user-agent": UA, accept: "application/json" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) return null;
  const body = (await response.json()) as {
    chart?: {
      result?: Array<{
        timestamp?: number[];
        meta?: {
          currency?: string;
          longName?: string;
          shortName?: string;
          exchangeTimezoneName?: string;
          currentTradingPeriod?: { regular?: { start?: number; end?: number } };
        };
        indicators?: { quote?: Array<{ close?: Array<number | null> }> };
        events?: { dividends?: Record<string, { amount?: number; date?: number }> };
      } | null>;
    };
  };
  const result = body.chart?.result?.[0];
  if (!result) return null;
  const closes = result.indicators?.quote?.[0]?.close ?? [];
  const stamps = result.timestamp ?? [];
  const points: Array<{ price: number; time: number }> = [];
  closes.forEach((close, index) => {
    if (close != null && Number.isFinite(close)) points.push({ price: close, time: stamps[index] ?? 0 });
  });
  if (!points.length) return null;
  let last = points[points.length - 1];
  const regular = result.meta?.currentTradingPeriod?.regular;
  const now = Date.now() / 1000;
  if (
    regular?.start &&
    regular?.end &&
    now >= regular.start &&
    now < regular.end &&
    points.length >= 2
  ) {
    last = points[points.length - 2];
  }
  const prior = [...points].reverse().find((point) => point.time < last.time) ?? null;
  const zone = result.meta?.exchangeTimezoneName || "UTC";
  let currency = (result.meta?.currency || "").toUpperCase();
  let price = last.price;
  let priorPrice = prior?.price ?? null;
  const quoted = result.meta?.currency || "";
  if (currency === "ILA") {
    price /= 100;
    if (priorPrice != null) priorPrice /= 100;
    currency = "ILS";
  }
  if (quoted === "GBp" || quoted.toUpperCase() === "GBX") {
    price /= 100;
    if (priorPrice != null) priorPrice /= 100;
    currency = "GBP";
  }
  return {
    price: roundQuote(price),
    prior: priorPrice == null ? null : roundQuote(priorPrice),
    asOf: dayInZone(zone, new Date(last.time * 1000)),
    currency,
    name: result.meta?.longName || result.meta?.shortName || null,
  };
}

function parseBoiCsv(text: string): FxSeries {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const header = lines[0].split(",");
  const dateIndex = header.indexOf("TIME_PERIOD");
  const valueIndex = header.indexOf("OBS_VALUE");
  if (dateIndex < 0 || valueIndex < 0) return [];
  const points: Array<[string, number]> = [];
  for (const line of lines.slice(1)) {
    const cells = line.split(",");
    const date = cells[dateIndex] ?? "";
    const value = Number(cells[valueIndex]);
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(value) && value > 0) points.push([date, value]);
  }
  return normalizeSeries(points);
}

function withSpot(series: FxSeries, date: string, rate: number | null | undefined) {
  if (!date || rate == null || !Number.isFinite(rate) || rate <= 0) return series;
  return normalizeSeries([...series.filter((point) => point[0] !== date), [date, rate]]);
}

async function bankOfIsraelRates() {
  const spotUrl = "https://www.boi.org.il/PublicApi/GetExchangeRates";
  const interestUrl = "https://www.boi.org.il/PublicApi/GetInterest";
  const historyUrl = (series: string) =>
    `https://edge.boi.gov.il/FusionEdgeServer/sdmx/v2/data/dataflow/BOI.STATISTICS/EXR/1.0/${series}?startperiod=2000-01-01&format=csv`;
  const headers = { "user-agent": UA, accept: "application/json" };
  const [spotRes, interestRes, usdRes, eurRes, gbpRes] = await Promise.all([
    fetch(spotUrl, { headers, signal: AbortSignal.timeout(12_000) }).catch(() => null),
    fetch(interestUrl, { headers, signal: AbortSignal.timeout(12_000) }).catch(() => null),
    fetch(historyUrl("RER_USD_ILS"), { headers: { ...headers, accept: "text/csv" }, signal: AbortSignal.timeout(20_000) }).catch(() => null),
    fetch(historyUrl("RER_EUR_ILS"), { headers: { ...headers, accept: "text/csv" }, signal: AbortSignal.timeout(20_000) }).catch(() => null),
    fetch(historyUrl("RER_GBP_ILS"), { headers: { ...headers, accept: "text/csv" }, signal: AbortSignal.timeout(20_000) }).catch(() => null),
  ]);
  const spot = spotRes?.ok
    ? ((await spotRes.json()) as {
        exchangeRates?: Array<{ key: string; currentExchangeRate: number; lastUpdate?: string }>;
      })
    : null;
  const interest = interestRes?.ok
    ? ((await interestRes.json()) as { currentInterest?: number })
    : null;
  const usd = spot?.exchangeRates?.find((row) => row.key === "USD") ?? null;
  const eur = spot?.exchangeRates?.find((row) => row.key === "EUR") ?? null;
  const gbp = spot?.exchangeRates?.find((row) => row.key === "GBP") ?? null;
  const updated = usd?.lastUpdate ? new Date(usd.lastUpdate) : null;
  const asOf =
    updated && !Number.isNaN(updated.getTime())
      ? dayInZone("Asia/Jerusalem", updated)
      : dayInZone("Asia/Jerusalem", new Date());
  const usdHistory = withSpot(usdRes?.ok ? parseBoiCsv(await usdRes.text()) : [], asOf, usd?.currentExchangeRate);
  const eurHistory = withSpot(eurRes?.ok ? parseBoiCsv(await eurRes.text()) : [], asOf, eur?.currentExchangeRate);
  const gbpHistory = withSpot(gbpRes?.ok ? parseBoiCsv(await gbpRes.text()) : [], asOf, gbp?.currentExchangeRate);
  const boi = interest?.currentInterest;
  const prime = boi != null && Number.isFinite(boi) ? Math.round((boi + 1.5) * 100) / 100 : null;
  return {
    usdIls: usd?.currentExchangeRate ?? null,
    eurIls: eur?.currentExchangeRate ?? null,
    gbpIls: gbp?.currentExchangeRate ?? null,
    primeRate: prime,
    asOf,
    usdHistory,
    eurHistory,
    gbpHistory,
  };
}

function parseNumber(raw: string) {
  const value = Number(raw.replace(/,/g, ""));
  return Number.isFinite(value) && value > 0 ? value : null;
}

function parseBizportal(html: string) {
  if (html.includes("שגיאת 404") || html.includes("העמוד שחיפשת אינו קיים")) return null;
  const redemption = html.match(/מחיר פדיון<\/div>\s*<div class="num">([\d,.]+)/);
  const lastTrade = html.match(/שער אחרון<\/div>\s*<div class="num">([\d,.]+)/);
  const paper = html.match(/id="paper_change"[\s\S]{0,700}?class="num">([\d,.]+)/);
  const raw = redemption?.[1] ?? lastTrade?.[1] ?? paper?.[1];
  if (!raw) return null;
  const price = parseNumber(raw);
  if (price == null) return null;
  const title = html.match(/<title>\s*([^|<]+)/);
  return {
    price: roundQuote(price),
    name: title?.[1]?.trim() || null,
  };
}

async function bizportalPrice(securityId: string) {
  const paths = [
    `https://www.bizportal.co.il/mutualfunds/quote/generalview/${securityId}`,
    `https://www.bizportal.co.il/capitalmarket/quote/generalview/${securityId}`,
  ];
  for (const url of paths) {
    try {
      const response = await fetch(url, {
        headers: { "user-agent": UA, "accept-language": "he" },
        signal: AbortSignal.timeout(12_000),
        redirect: "follow",
      });
      if (!response.ok) continue;
      const parsed = parseBizportal(await response.text());
      if (parsed) return parsed;
    } catch {
      continue;
    }
  }
  return null;
}

async function datedFundPrice(securityId: string) {
  try {
    const response = await fetch(`https://finance.themarker.com/mtf/${securityId}`, {
      headers: { accept: "text/html" },
      signal: AbortSignal.timeout(8_000),
    });
    if (response.ok) {
      return parseFundQuote(await response.text(), securityId, dayInZone("Asia/Jerusalem", new Date()));
    }
  } catch {
    // If the provider is unavailable, try the existing quote source.
  }
  return null;
}

function currencyMatches(holding: Currency, quote: string) {
  if (!quote) return true;
  if (quote === "ILS") return holding === "ILS";
  if (quote === "USD") return holding === "USD";
  if (quote === "EUR") return holding === "EUR";
  if (quote === "GBP") return holding === "GBP";
  return true;
}

const EURO_SUFFIXES = ["DE", "PA", "AS", "MI", "MC", "BR", "IR", "VI", "LS", "HE"];

function yahooHit(base: QuoteResponse, bar: YahooBar, extra: Partial<QuoteResponse> = {}): QuoteResponse {
  return {
    ...base,
    ok: true,
    price: bar.price,
    prior: bar.prior,
    asOf: bar.asOf,
    source: "yahoo",
    name: bar.name,
    ...extra,
  };
}

async function euroListing(symbol: string): Promise<{ bar: YahooBar; quoteSymbol: string } | null> {
  const found = await Promise.all(
    EURO_SUFFIXES.map(async (suffix) => {
      const quoteSymbol = `${symbol}.${suffix}`;
      try {
        const bar = await yahooChart(quoteSymbol, "15d");
        return bar?.currency === "EUR" ? { bar, quoteSymbol } : null;
      } catch {
        return null;
      }
    }),
  );
  return found.find((row) => row != null) ?? null;
}

async function quoteOne(item: QuoteRequest): Promise<QuoteResponse> {
  const base = {
    holdingId: item.holdingId,
    ok: false,
    price: null,
    prior: null,
    asOf: null,
    source: null as QuoteResponse["source"],
    name: null as string | null,
  };
  const symbol = yahooSymbol(item);
  const explicitVenue = Boolean(item.quoteSymbol.trim() || item.symbol.includes("."));
  if (symbol && !/^\d+$/.test(symbol)) {
    try {
      const bar = await yahooChart(symbol, "15d");
      if (bar && currencyMatches(item.currency, bar.currency)) return yahooHit(base, bar);
      if (bar && explicitVenue && !currencyMatches(item.currency, bar.currency)) {
        return { ...base, error: `Quote came back in ${bar.currency}, not ${item.currency}.` };
      }
    } catch {
      /* try another venue */
    }
  }
  const bare = item.symbol.trim();
  const letter = Boolean(bare) && !bare.includes(".") && !/^\d+$/.test(bare);
  if (letter && item.currency === "EUR") {
    const hit = await euroListing(bare);
    if (hit) {
      return yahooHit(base, hit.bar, { exchange: "OTHER", currency: "EUR", quoteSymbol: hit.quoteSymbol });
    }
  }
  if (letter && item.currency === "GBP" && item.exchange !== "LSE") {
    try {
      const bar = await yahooChart(`${bare}.L`, "15d");
      if (bar && bar.currency === "GBP") {
        return yahooHit(base, bar, { exchange: "LSE", currency: "GBP", quoteSymbol: `${bare}.L` });
      }
    } catch {
      /* no London listing */
    }
  }
  if (letter && item.currency !== "EUR" && item.currency !== "GBP" && item.exchange !== "TASE") {
    try {
      const bar = await yahooChart(`${bare}.TA`, "15d");
      if (bar && bar.currency === "ILS") {
        return {
          ...base,
          ok: true,
          price: bar.price,
          prior: bar.prior,
          asOf: bar.asOf,
          source: "yahoo",
          name: bar.name,
          exchange: "TASE",
          currency: "ILS",
        };
      }
    } catch {
      /* no Tel Aviv listing under that symbol */
    }
    try {
      const bar = await yahooChart(`${bare}.L`, "15d");
      if (bar && (bar.currency === "USD" || bar.currency === "GBP" || bar.currency === "EUR")) {
        return yahooHit(base, bar, { exchange: "LSE", currency: bar.currency, quoteSymbol: `${bare}.L` });
      }
    } catch {
      /* no London listing */
    }
  }
  if (/^\d+$/.test(item.symbol.trim()) && (item.exchange === "TASE" || !symbol)) {
    const securityId = item.symbol.trim();
    const dateQuote = item.currency === "ILS" ? await datedFundPrice(securityId) : null;
    if (dateQuote) return { ...base, ...dateQuote, ok: true, source: "themarker" };
    const page = await bizportalPrice(securityId);
    if (page && item.currency === "ILS") {
      const named = {
        ...item,
        exchange: "TASE" as const,
        currency: "ILS" as const,
        name: page.name ?? item.name,
        assetClass: assetOf(item.symbol, page.name ?? item.name),
      };
      const price = isIsraeliEtf(named) ? shekelQuote(page.price) : page.price;
      return {
        ...base,
        ok: true,
        price,
        prior: null,
        asOf: null, // The scraped price has no verified trading date.
        source: "bizportal",
        name: page.name,
      };
    }
    if (page && item.currency !== "ILS") {
      return { ...base, error: "Israeli fund pages are in shekels." };
    }
  }
  return { ...base, error: "No last close found." };
}

async function mapPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>) {
  const out: R[] = new Array(items.length);
  let index = 0;
  async function worker() {
    while (index < items.length) {
      const current = index;
      index += 1;
      out[current] = await fn(items[current]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return out;
}

export const refreshQuotes = createServerFn({ method: "POST" })
  .validator((input: { items: QuoteRequest[] }) => {
    if (!input || !Array.isArray(input.items)) throw new Error("Missing quote list.");
    return {
      items: input.items.slice(0, 40).map((item) => ({
        holdingId: String(item.holdingId).slice(0, 80),
        symbol: String(item.symbol ?? "").slice(0, 32),
        exchange: item.exchange,
        quoteSymbol: String(item.quoteSymbol ?? "").slice(0, 32),
        currency: item.currency,
        assetClass: item.assetClass,
        name: String(item.name ?? "").slice(0, 120),
      })),
    };
  })
  .handler(async ({ data }) => {
    const [quotes, fx] = await Promise.all([
      mapPool(data.items, 4, quoteOne),
      bankOfIsraelRates().catch(() => null),
    ]);
    return {
      quotes,
      fx: fx ?? {
        usdIls: null,
        eurIls: null,
        gbpIls: null,
        primeRate: null,
        asOf: dayInZone("Asia/Jerusalem", new Date()),
        usdHistory: [],
        eurHistory: [],
        gbpHistory: [],
      },
    };
  });

export const fetchDividends = createServerFn({ method: "POST" })
  .validator((input: { symbol: string; exchange: Exchange; quoteSymbol: string }) => ({
    symbol: String(input.symbol ?? "").slice(0, 32),
    exchange: input.exchange,
    quoteSymbol: String(input.quoteSymbol ?? "").slice(0, 32),
  }))
  .handler(async ({ data }) => {
    const symbol = yahooSymbol({
      holdingId: "",
      symbol: data.symbol,
      exchange: data.exchange,
      quoteSymbol: data.quoteSymbol,
      currency: "USD",
      assetClass: "stock",
      name: "",
    });
    if (!symbol) return { events: [] as Array<{ exDate: string; perShare: number }> };
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1mo&range=15y&events=div`;
    const response = await fetch(url, {
      headers: { "user-agent": UA, accept: "application/json" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) return { events: [] };
    const body = (await response.json()) as {
      chart?: {
        result?: Array<{
          meta?: { exchangeTimezoneName?: string; currency?: string };
          events?: { dividends?: Record<string, { amount?: number; date?: number }> };
        } | null>;
      };
    };
    const result = body.chart?.result?.[0];
    const zone = result?.meta?.exchangeTimezoneName || "America/New_York";
    const quoted = result?.meta?.currency || "";
    const pence = quoted === "GBp" || quoted.toUpperCase() === "GBX";
    const events = Object.values(result?.events?.dividends ?? {})
      .filter((row) => row.date && row.amount)
      .map((row) => ({
        exDate: dayInZone(zone, new Date((row.date as number) * 1000)),
        perShare: pence ? (row.amount as number) / 100 : (row.amount as number),
      }))
      .sort((a, b) => (a.exDate < b.exDate ? 1 : -1));
    return { events };
  });
