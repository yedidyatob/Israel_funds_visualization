import { parseNum } from "@/lib/format";
import { applyAgorotScale } from "@/lib/portfolio/agorot";
import { normalizeSeries } from "@/lib/portfolio/fx";
import type {
  AssetClass,
  BookData,
  Currency,
  Exchange,
  Holding,
  Lot,
  Sale,
} from "@/lib/portfolio/types";

export type ImportedSecurities = {
  bookName: string;
  holdings: Holding[];
  lots: Lot[];
  sales: Sale[];
};

const EXCHANGES: Record<string, Exchange> = {
  ARCX: "ARCA",
  ARCA: "ARCA",
  NYSEARCA: "ARCA",
  XNAS: "NASDAQ",
  NASDAQ: "NASDAQ",
  XNYS: "NYSE",
  NYSE: "NYSE",
  TASE: "TASE",
  TLV: "TASE",
  LSE: "LSE",
  XLON: "LSE",
};

function headerKey(row: Record<string, unknown>) {
  const map = new Map<string, string>();
  for (const key of Object.keys(row)) map.set(key.trim().toLowerCase(), key);
  return (name: string) => {
    const key = map.get(name.toLowerCase());
    return key ? row[key] : undefined;
  };
}

export function coerceDate(value: unknown) {
  if (value == null || value === "") return "";
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jerusalem",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(value);
  }
  if (typeof value === "number" && value > 20_000 && value < 80_000) {
    return new Date(Date.UTC(1899, 11, 30) + value * 86_400_000).toISOString().slice(0, 10);
  }
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  if (/^\d{4}-\d{2}-\d{2}T/.test(text)) {
    const date = new Date(text);
    if (!Number.isNaN(date.getTime())) {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jerusalem",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(date);
    }
  }
  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime()) && text.length > 6) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jerusalem",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(parsed);
  }
  return "";
}

function coerceNum(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") return parseNum(value);
  return null;
}

function currencyOf(value: unknown): Currency {
  const text = String(value ?? "ILS").toUpperCase();
  if (text.startsWith("US")) return "USD";
  if (text.startsWith("EU")) return "EUR";
  if (text.startsWith("GB") || text === "POUND" || text === "STERLING") return "GBP";
  if (text === "USD" || text === "ILS" || text === "EUR" || text === "GBP") return text;
  return "ILS";
}

export function assetOf(symbol: string, name: string): AssetClass {
  const text = `${symbol} ${name}`.toLowerCase();
  if (text.includes("כספית") || text.includes("money market")) return "money_market";
  if (text.includes("אג\"ח") || text.includes("bond")) return "bond";
  if (/^\d+$/.test(symbol) || text.includes("etf") || text.includes("סל")) return "etf";
  return "stock";
}

/** A security number is Tel Aviv. A euro or pound currency is looked up on a European venue. */
export function inferListing(symbol: string, currency: Currency): { exchange: Exchange; currency: Currency; assetClass: AssetClass } {
  const clean = symbol.trim();
  if (/^\d{4,}$/.test(clean) || /\.TA$/i.test(clean)) {
    return { exchange: "TASE", currency: "ILS", assetClass: assetOf(clean, "") };
  }
  if (/\.L$/i.test(clean) || currency === "GBP") return { exchange: "LSE", currency, assetClass: "stock" };
  if (currency === "EUR" || /\.(DE|PA|AS|MI|MC|BR|IR|VI|LS|HE)$/i.test(clean)) {
    return { exchange: "OTHER", currency, assetClass: assetOf(clean, "") };
  }
  if (currency === "ILS") return { exchange: "TASE", currency: "ILS", assetClass: "stock" };
  return { exchange: "NASDAQ", currency, assetClass: "stock" };
}

function parseRows(rows: Record<string, unknown>[]): ImportedSecurities {
  if (!rows.length) throw new Error("The file is empty.");
  const sample = headerKey(rows[0]);
  if (sample("symbol") == null && sample("security name") == null) {
    throw new Error("This doesn't look like a Donatello export.");
  }
  const holdings = new Map<string, Holding>();
  const lots: Lot[] = [];
  const sales: Sale[] = [];
  let bookName = "Imported";

  rows.forEach((row, index) => {
    const cell = headerKey(row);
    const symbol = String(cell("symbol") ?? "").trim();
    const name = String(cell("security name") ?? symbol).trim();
    if (!symbol || symbol.toLowerCase() === "symbol") return;
    const portfolio = String(cell("portfolio name") ?? "").trim();
    if (portfolio) bookName = portfolio;
    const currency = currencyOf(cell("currency"));
    const key = `${symbol.toUpperCase()}|${currency}`;
    const exchange = EXCHANGES[String(cell("exchange") ?? "").trim().toUpperCase()] ?? "OTHER";
    const price = coerceNum(cell("current price"));
    let holding = holdings.get(key);
    if (!holding) {
      holding = {
        id: crypto.randomUUID(),
        symbol,
        name,
        exchange,
        currency,
        assetClass: assetOf(symbol, name),
        quoteSymbol: "",
        lastClose: price,
        priorClose: null,
        priceAsOf: null,
        priceSource: price != null ? "import" : null,
      };
      holdings.set(key, holding);
    } else if (holding.lastClose == null && price != null) {
      holding.lastClose = price;
      holding.priceSource = "import";
    }
    const shares = coerceNum(cell("share count"));
    const cost = coerceNum(cell("purchase price"));
    const acquiredOn = coerceDate(cell("purchase date"));
    if (shares == null || cost == null || !acquiredOn || shares <= 0) {
      throw new Error(`Row ${index + 2} is missing a purchase date, price, or share count.`);
    }
    const lotId = crypto.randomUUID();
    lots.push({
      id: lotId,
      holdingId: holding.id,
      acquiredOn,
      shares,
      costPerShare: cost,
      fee: 0,
    });
    const soldOn = coerceDate(cell("sell date"));
    const sellPrice = coerceNum(cell("sell price"));
    if (soldOn && sellPrice != null) {
      sales.push({
        id: crypto.randomUUID(),
        lotId,
        holdingId: holding.id,
        soldOn,
        shares,
        pricePerShare: sellPrice,
        fee: 0,
      });
    }
  });

  if (!holdings.size) throw new Error("No positions found in that file.");
  const securities = applyAgorotScale({ holdings: [...holdings.values()], lots, sales });
  return { bookName, ...securities };
}

function parseCsv(text: string) {
  const cleaned = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let cell = "";
  let row: string[] = [];
  let quoted = false;
  for (let i = 0; i < cleaned.length; i += 1) {
    const char = cleaned[i];
    if (quoted) {
      if (char === '"') {
        if (cleaned[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += char;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === "," || char === "\t") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (char !== "\r") cell += char;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const [header, ...body] = rows.filter((line) => line.some((value) => value.trim()));
  if (!header) return [];
  return body.map((line) => {
    const record: Record<string, unknown> = {};
    header.forEach((key, index) => {
      record[key.trim()] = line[index] ?? "";
    });
    return record;
  });
}

export async function parseDonatelloFile(file: File): Promise<ImportedSecurities> {
  const buffer = await file.arrayBuffer();
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv") || name.endsWith(".tsv") || name.endsWith(".txt")) {
    return parseRows(parseCsv(new TextDecoder().decode(buffer)));
  }
  const XLSX = await import("./sheet");
  const workbook = XLSX.read(buffer, { type: "array", cellDates: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: true });
  return parseRows(rows);
}

function csvCell(value: string | number | null | undefined) {
  const text = value == null ? "" : String(value);
  if (/[",\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

export function toDonatelloCsv(book: BookData) {
  const header = [
    "Portfolio Name",
    "Symbol",
    "Security Name",
    "Exchange",
    "Currency",
    "Purchase Date",
    "Purchase Price",
    "Sell Date",
    "Sell Price",
    "Share Count",
    "Current Price",
    "Current Value",
    "Unit",
  ];
  const lines = [header.join(",")];
  for (const lot of book.lots) {
    const holding = book.holdings.find((row) => row.id === lot.holdingId);
    if (!holding) continue;
    const sales = book.sales.filter((sale) => sale.lotId === lot.id);
    const sold = sales.reduce((sum, sale) => sum + sale.shares, 0);
    const open = Math.max(0, lot.shares - sold);
    const push = (shares: number, sellDate: string, sellPrice: number | "") => {
      const value = holding.lastClose != null ? shares * holding.lastClose : "";
      lines.push(
        [
          book.settings.bookName,
          holding.symbol,
          holding.name,
          holding.exchange === "ARCA" ? "ARCX" : holding.exchange === "NASDAQ" ? "XNAS" : holding.exchange,
          holding.currency,
          lot.acquiredOn,
          lot.costPerShare,
          sellDate,
          sellPrice,
          shares,
          holding.lastClose ?? "",
          value,
          "ILS",
        ]
          .map(csvCell)
          .join(","),
      );
    };
    if (open > 1e-8) push(open, "", "");
    for (const sale of sales) push(sale.shares, sale.soldOn, sale.pricePerShare);
  }
  return `\uFEFF${lines.join("\n")}`;
}

export function bookSnapshot(book: BookData): BookData {
  return {
    holdings: book.holdings,
    lots: book.lots,
    sales: book.sales,
    dividends: book.dividends,
    deposits: book.deposits,
    benefits: book.benefits,
    settings: book.settings,
  };
}

export function fromJson(text: string): BookData {
  const parsed = JSON.parse(text) as Partial<BookData>;
  if (!parsed || !Array.isArray(parsed.holdings) || !Array.isArray(parsed.lots)) {
    throw new Error("That file isn't a Cheshbon backup.");
  }
  if (!parsed.settings?.displayCurrency) throw new Error("The backup is missing its settings.");
  const book: BookData = {
    holdings: parsed.holdings,
    lots: parsed.lots,
    sales: parsed.sales ?? [],
    dividends: parsed.dividends ?? [],
    deposits: parsed.deposits ?? [],
    benefits: (parsed.benefits ?? []).map((account) => ({ ...account, availableOn: account.availableOn ?? null })),
    settings: {
      ...parsed.settings,
      fxUsd: normalizeSeries(parsed.settings.fxUsd),
      fxEur: normalizeSeries(parsed.settings.fxEur),
      fxGbp: normalizeSeries(parsed.settings.fxGbp),
      gbpIls: parsed.settings.gbpIls && parsed.settings.gbpIls > 0 ? parsed.settings.gbpIls : 4.2,
      agorotScaled: parsed.settings.agorotScaled ?? false,
    },
  };
  const scaled = applyAgorotScale(book);
  return {
    ...book,
    ...scaled,
    settings: { ...book.settings, agorotScaled: true },
  };
}

export function downloadText(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
