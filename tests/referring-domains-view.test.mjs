import assert from "node:assert/strict";
import test from "node:test";
import { filterReferringDomains, referringDomainsCsv, referringDomainsProviderTotal } from "../public/v2-referring-domains.js";

test("referring domains preserve the supplier order and current filters in the page export", () => {
  const items = [
    { domain: "Ranked-one.example", rank: 0, backlinks: 0, quality: { score: 5, code: "review", label: "Review" } },
    { domain: "ranked-two.example", rank: null, quality: { code: "review", label: "Review" } },
    { domain: "ranked-strong.example", quality: { code: "strong" } },
  ];
  const filters = { query: "RANKED", risk: "review" };
  const data = { target: "own.example", scope: "domain_with_subdomains", sort: "rank", generated_at: "2026-12-09T08:30:00Z",
    pagination: { total_count: 73, items_count: 3, page: 2, limit: 25 }, items };
  const rows = filterReferringDomains(items, filters);
  assert.deepEqual(rows, items.slice(0, 2));
  const csv = referringDomainsCsv(rows, data, { cached: true }, filters);
  assert.match(csv, /"Ranked-one\.example",5,"Review",0,0/);
  assert.match(csv, /"ranked-two\.example","","Review",""/);
  assert.match(csv, /"own\.example","domain_with_subdomains","DataForSEO cache","2026-12-09T08:30:00Z","rank",2,25,73,3,2,"RANKED","review"/);
});

test("referring domains distinguish a verified zero from a legacy missing total", () => {
  assert.equal(referringDomainsProviderTotal({ total_count: 0 }), null);
  assert.equal(referringDomainsProviderTotal({ total_count: 0, provider_total_count: 0 }), 0);
  assert.equal(referringDomainsProviderTotal({ total_count: 10, provider_total_count: null }), null);
  assert.equal(referringDomainsProviderTotal({ total_count: 10 }), 10);
});
