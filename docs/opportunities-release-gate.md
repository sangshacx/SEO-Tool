# Opportunities release gate

## V3 production candidate

- The production candidate is `45f1b4fd70c4f3cb1d6e3a7087524bc998af39ed` on `codex/v3-production-candidate`. It has both `main@f397e76` and `seo-pro-v3@1355cbd` as parents. Its application files match the verified V3 build and it carries the main-only tooling.
- Production currently deploys `main` and has D1 migrations 0001–0023. Before any write, recheck the exact candidate, current production deployment, isolated bindings, ledger, and D1 Time Travel availability. The checked-in Wrangler migration config targets preview only.
- After explicit approval of production migration and cutover, record the active Pages rollback deployment and retrieve a fresh production D1 bookmark immediately before migration. Keep the bookmark in controlled release records.
- Apply the pending production migrations in order, 0024, 0025, 0026, 0027, 0028, 0029, 0030 and 0031, using the separately verified production binding. Check the ledger and required tables before updating `main`. Stop the cutover if migration or validation fails.
- After deploying the reviewed candidate, check the final deployment SHA, Access behavior and cache-only product paths. If the application must roll back, use the previous successful Pages deployment and record the Git reconciliation. Treat D1 recovery as a separate decision. Restoring a bookmark can remove writes made after it.

Audit branch only; existing Cloudflare deploy/migrate workflows target seo-pro-v2, not this branch. Do not reuse without confirming production branch, distinct preview D1/KV bindings and Access protection for every preview alias/immutable deployment. Existing API access helper checks trusted edge header presence, not cryptographic JWT; edge protection must be validated before live deploy. Full isolated tests, fresh migration replay, baseline sync quality, property isolation and legacy incomplete-window suppression. Before preview: verify account/project and dedicated resources, backup preview DB, confirm no production binding, apply 0024/0025 only as tracked migrations, verify Access unauthorized rejection and authorized cache-only routes, check no unexpected provider calls. Test real data explicitly after user approval; no paid API requests by default. No production actions. Pending: actual preview credentials/bindings, provider configuration, real-data calibration and independent end-to-end audit.

## Legacy regression reconciliation

Original V3: 621/627, six failures. Two date-sensitive chart tests fixed with injected clock, real rolling window retained and future observations rejected. Domain Intelligence secondary route retained. Three migration contracts updated to verify dynamic ledger filename list and exact schema probes rather than hard-coded counts. Old preview workflow remains restricted to its existing branch; no remote migration triggered by this change.
