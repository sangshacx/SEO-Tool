#!/usr/bin/env bash
set -euo pipefail

scratch="$(mktemp -d)"
repo="$PWD"
mkdir "$scratch/project"
cp -R public functions src migrations "$scratch/project/"
cd "$scratch/project"
pages_pid=""
cleanup() {
  if [ -n "$pages_pid" ]; then kill "$pages_pid" 2>/dev/null || true; fi
}
trap cleanup EXIT

cache_id="00000000000000000000000000000001"
database_id="00000000-0000-0000-0000-000000000001"
cat > wrangler.jsonc <<JSON
{
  "name": "seo-tool-runtime-test",
  "pages_build_output_dir": "./public",
  "compatibility_date": "2025-01-01",
  "kv_namespaces": [{ "binding": "CACHE", "id": "$cache_id" }],
  "d1_databases": [{
    "binding": "DB",
    "database_name": "seo-tool-runtime-test",
    "database_id": "$database_id"
  }]
}
JSON

npm install --no-audit --no-fund --prefix "$scratch" wrangler@4.172.1
wrangler="$scratch/node_modules/.bin/wrangler"
runtime_state="$scratch/state"
node "$repo/scripts/verify-dataforseo-pages.mjs" --fixture "$scratch/keyword-gap.json" > "$scratch/keyword-gap-key"
"$wrangler" d1 migrations apply DB --local --persist-to "$runtime_state"
"$wrangler" kv key put "$(cat "$scratch/keyword-gap-key")" --path "$scratch/keyword-gap.json" \
  --binding CACHE --local --persist-to "$runtime_state"
"$wrangler" pages dev --persist-to "$runtime_state" --ip 127.0.0.1 --port 8788 \
  --binding DATAFORSEO_ENABLED=false --kv "CACHE=$cache_id" --d1 "DB=$database_id" \
  > "$scratch/pages.log" 2>&1 &
pages_pid=$!
if ! node "$repo/scripts/verify-dataforseo-pages.mjs"; then
  cat "$scratch/pages.log"
  exit 1
fi
"$wrangler" d1 execute DB --local --persist-to "$runtime_state" --json \
  --command "SELECT cache_hit, task_count, actual_cost_usd FROM api_usage WHERE operation = 'keyword_gap'" \
  | jq -e '.[0].results == [{"cache_hit":1,"task_count":0,"actual_cost_usd":0}]'
