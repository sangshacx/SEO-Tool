// Explicit site-specific phrase matching; not AI classification or automatic spam diagnosis.
export const RELEVANCE_VERSION = "site-relevance-v0.1";
const fields = ["product_terms", "buyer_terms", "exclude_terms"];
function tokens(value) {
  return String(value ?? "").normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}
function phraseMatch(query, term) {
  const needle = tokens(term);
  if (!needle.length) return false;
  if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(term))
    return query.join(" ").includes(needle.join(" "));
  return query.some((_, i) => needle.every((part, j) => query[i+j] === part));
}
export function normalizeRelevanceProfile(input) {
  if (input == null) return Object.fromEntries(fields.map(key => [key, []]));
  if (typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some(key => !fields.includes(key))) throw new Error("INVALID_RELEVANCE_PROFILE");
  return Object.fromEntries(fields.map(key => {
    const list = input[key] ?? [];
    if (!Array.isArray(list) || list.length > 80 ||
        list.some(x => typeof x !== "string" || x.length > 120 || !tokens(x).length))
      throw new Error("INVALID_RELEVANCE_PROFILE");
    return [key, [...new Set(list.map(x => x.normalize("NFKC").trim().toLowerCase()))]];
  }));
}
export function relevanceConfigured(profile) {
  return fields.some(key => profile[key]?.length > 0);
}
export function classifyRelevance(query, profile) {
  const parts = tokens(query);
  const excluded = profile.exclude_terms.filter(term => phraseMatch(parts, term));
  const products = profile.product_terms.filter(term => phraseMatch(parts, term));
  const buyers = profile.buyer_terms.filter(term => phraseMatch(parts, term));
  return {status: excluded.length ? "excluded" : products.length ? "matched" : "unknown",
    product_matches: products, buyer_matches: buyers, exclusion_matches: excluded};
}
