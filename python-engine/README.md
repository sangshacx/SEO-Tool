# SEO Pro V3 — Phase 14 offline keyword engine

This is an isolated proof of concept based on SEO Pro V2, not a replacement or a deployed web feature. Python 3.13 recommended; standard library only. No network access, API credentials, paid requests, pandas or database writes.

## Run

Export a UTF-8 CSV from GSC or a keyword data provider. Use one source and reporting period per file. Supply the actual site and period. Country/language are optional; leave unknown values blank. Row-level site, country, language, device and page are preserved when present.

From the repository root (PowerShell):

```powershell
python python-engine/engine.py "D:\SEO\keywords.csv" "D:\SEO\report.json" --source gsc --site example.com --period "2026-11-01 to 2026-11-30"
python -m unittest discover -s python-engine -v
```

Replace the example paths/site/period with actual values. Output path must not already exist. Input is never overwritten.

## Output

JSON: normalized records, missing/invalid metric warnings, exact normalized duplicate counts, site/market/device summaries, word frequency across distinct keywords within each group, GSC opportunity candidates (average position 4–20 and at least 100 impressions by default). No synthesized search volume, KD or ranking forecast. Supports UTF-8 BOM, common English/Chinese GSC headings, and canonical SEO CSV columns. Max 100,000 rows; no silent truncation.

Use a single consistent dimension set per export. Do not sum overlapping GSC exports. This version does not perform embedding/semantic clustering, Excel import, CSV export, direct GSC API syncing, website UI integration or D1 writeback. Word segmentation is lexical and is not suitable as a full CJK tokenizer. Tests use synthetic fixtures only, not actual keyword research.

## Next

Validate actual exported CSVs; add provider-specific adapters, Excel report, and evaluate TF-IDF/embeddings against cached SERP evidence. Keep Cost Guard and review-only writeback.
