"""Offline keyword analysis. No network, credentials, pandas or paid requests."""
import argparse
import csv
import json
import math
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

VERSION = "0.1.0"
MAX_ROWS = 100_000
ALIASES = {
    "keyword": ("keyword", "query", "top queries", "关键词", "查询"),
    "site": ("site", "site_domain", "website", "网站"),
    "country": ("country", "location_code", "location", "国家"),
    "language": ("language", "language_code", "语言"),
    "device": ("device", "设备"),
    "page": ("page", "url", "landing page", "页面"),
    "date": ("date", "日期"),
    "clicks": ("clicks", "点击次数", "点击量"),
    "impressions": ("impressions", "展示次数", "曝光量"),
    "position": ("position", "average position", "排名", "平均排名"),
    "search_volume": ("search_volume", "search volume", "avg. monthly searches", "月搜索量"),
}
METRICS = ("clicks", "impressions", "position", "search_volume")


def normalize(value):
    return " ".join(unicodedata.normalize("NFKC", str(value or "")).casefold().split())


def number(value):
    value = str(value or "").strip().replace(",", "")
    if not value:
        return None
    try:
        result = float(value)
        if math.isfinite(result) and result >= 0:
            return result
    except ValueError:
        pass
    return None


def analyze(path, *, source, site, country="", language="", period="", min_impressions=100):
    if source not in {"gsc", "dataforseo", "keyword_planner", "other"}:
        raise ValueError("Unsupported data source")
    if not site.strip() or not period.strip():
        raise ValueError("Site and data period are required")
    if min_impressions < 1:
        raise ValueError("min_impressions must be positive")
    groups = defaultdict(lambda: {"keywords": set(), "rows": 0})
    records, opportunities, seen = [], [], set()
    duplicates = invalid = total = 0
    warnings = Counter()
    with Path(path).open(encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file)
        headers = {normalize(h): h for h in (reader.fieldnames or [])}
        if len(headers) != len(reader.fieldnames or []):
            raise ValueError("Ambiguous duplicate CSV header")
        fields = {k: next((headers[a] for a in aliases if a in headers), None)
                  for k, aliases in ALIASES.items()}
        if fields["keyword"] is None:
            raise ValueError("CSV requires a keyword or query column")
        for row in reader:
            total += 1
            if total > MAX_ROWS:
                raise ValueError("CSV exceeds 100000 rows; split the input")
            if None in row or any(v is None for v in row.values()):
                invalid += 1
                continue
            def get(key, default=""):
                return str(row.get(fields[key], "") or "").strip() or default
            keyword = normalize(get("keyword"))
            if not keyword:
                invalid += 1
                continue
            record = {"keyword": keyword, "original_keyword": get("keyword"),
                      "source": source, "site": normalize(get("site", site)),
                      "country": normalize(get("country", country)),
                      "language": normalize(get("language", language)),
                      "device": normalize(get("device")), "page": get("page"),
                      "date": get("date"), "period": period}
            for key in METRICS:
                raw = get(key)
                record[key] = number(raw)
                if raw and record[key] is None:
                    warnings[key + "_invalid"] += 1
            if record["position"] == 0:
                record["position"] = None
                warnings["position_invalid"] += 1
            identity = tuple(v for k, v in record.items() if k != "original_keyword")
            if identity in seen:
                duplicates += 1
                continue
            seen.add(identity)
            imp, clicks, pos = (record[k] for k in ("impressions", "clicks", "position"))
            record["ctr"] = clicks / imp if source == "gsc" and imp and clicks is not None and clicks <= imp else None
            if source == "gsc" and imp is not None and clicks is not None and clicks > imp:
                warnings["clicks_exceed_impressions"] += 1
            records.append(record)
            key = tuple(record[k] for k in ("site", "country", "language", "device"))
            groups[key]["keywords"].add(keyword)
            groups[key]["rows"] += 1
            if source == "gsc" and imp is not None and imp >= min_impressions and pos is not None and 4 <= pos <= 20:
                opportunities.append({**record, "reason": "GSC position 4–20 and minimum impressions; review intent and page"})
    summaries = []
    for key, data in sorted(groups.items()):
        words = Counter(w for kw in data["keywords"] for w in re.findall(r"[^\W_]+", kw, re.UNICODE))
        summaries.append({**dict(zip(("site", "country", "language", "device"), key)),
                          "rows": data["rows"], "unique_keywords": len(data["keywords"]),
                          "word_frequency": sorted(words.items(), key=lambda x: (-x[1], x[0]))[:100]})
    opportunities.sort(key=lambda r: (-r["impressions"], r["position"], r["keyword"]))
    return {"version": VERSION, "source": source, "period": period, "input_rows": total,
            "valid_rows": len(records), "duplicate_rows": duplicates, "invalid_rows": invalid,
            "warnings": dict(warnings), "groups": summaries, "records": records,
            "opportunities": opportunities, "actual_cost_usd": 0,
            "limitations": ["Only supplied metrics; no search volume or KD inference.",
                            "Word frequency is lexical, not semantic clustering or search volume.",
                            "Exact normalized duplicate rows are removed, not summed.",
                            "Opportunities are candidates, not ranking predictions.",
                            "GSC exports may be incomplete; do not sum mixed dimensions or periods."]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--source", required=True, choices=["gsc", "dataforseo", "keyword_planner", "other"])
    parser.add_argument("--site", required=True)
    parser.add_argument("--period", required=True)
    parser.add_argument("--country", default="")
    parser.add_argument("--language", default="")
    parser.add_argument("--min-impressions", type=int, default=100)
    args = parser.parse_args()
    if args.input.resolve() == args.output.resolve():
        parser.error("Output must differ from input")
    report = analyze(args.input, source=args.source, site=args.site, period=args.period,
                     country=args.country, language=args.language, min_impressions=args.min_impressions)
    with args.output.open("x", encoding="utf-8") as file:
        json.dump(report, file, ensure_ascii=False, indent=2, allow_nan=False)
    print(f"Processed {report['valid_rows']} rows; report: {args.output}")


if __name__ == "__main__":
    main()
