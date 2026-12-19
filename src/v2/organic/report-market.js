import { normalizeMarketRequest } from "../markets/request-market.js";

// Reserve 0/all for internal cache separation, consistent with Dashboard.
// Neither value is a valid provider market or a country-history dimension.
export function normalizeOrganicReportMarket(body, { allowWorldwide = false } = {}) {
  if (body.scope === "worldwide" && allowWorldwide) {
    if ("location_code" in body || "language_code" in body || "location_name" in body || "language_name" in body) {
      throw new TypeError("Worldwide reports cannot specify a market.");
    }
    return { locationCode: 0, languageCode: "all" };
  }
  if (body.scope !== undefined && body.scope !== "market") {
    throw new TypeError("Unsupported organic report scope.");
  }
  return normalizeMarketRequest(body);
}

export function isWorldwideReport(locationCode, languageCode) {
  return locationCode === 0 && languageCode === "all";
}
