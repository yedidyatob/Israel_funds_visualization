import { roundQuote } from "./format.ts";

type FundQuote = { price: number; asOf: string; name: string };

/** Read the fund's own public quote, not the related instruments listed on the page. */
export function parseFundQuote(html: string, securityId: string, today: string): FundQuote | null {
  const embedded = html.match(/<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!embedded) return null;
  try {
    const page = JSON.parse(embedded[1]);
    if (page.query?.assetId !== securityId || page.query?.section !== "mtf") return null;
    const state = page.props?.apolloState;
    const assetRef = state?.ROOT_QUERY?.[`assets(${JSON.stringify({ ids: securityId })})`]?.[0]?.id;
    const detailRef = state?.ROOT_QUERY?.[`assets(${JSON.stringify({ ids: [securityId] })})`]?.[0]?.id;
    if (typeof assetRef !== "string" || typeof detailRef !== "string") return null;
    const asset = state[assetRef] ?? state[`$${assetRef}`];
    const detail = state[detailRef] ?? state[`$${detailRef}`];
    if (asset?.assetNumber !== securityId || asset.type !== "mtf" || typeof asset.name !== "string") return null;
    if (detail?.mainCurrency !== "שקל" || detail.lastTradeTime !== asset.lastTradeTime) return null;
    const raw = detail.redemptionPrice;
    const time = asset.lastTradeTime;
    if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0 || !Number.isSafeInteger(time) || time <= 0) return null;
    const asOf = new Date(time).toISOString().slice(0, 10);
    const price = roundQuote(raw / 100); // The published redemption price is in agorot.
    if (asOf > today || price <= 0) return null;
    return { price, asOf, name: asset.name };
  } catch {
    return null;
  }
}
