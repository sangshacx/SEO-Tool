import { json, safeHandler } from '../../src/server/http.js';
import { requireDatabase, requireUser } from '../../src/server/access.js';
import { rateLimit, usageSummary } from '../../src/server/ledger.js';
import { providerTestAvailable } from '../../src/server/provider.js';

export const onRequestGet = safeHandler(async ({ request, env }) => {
  const owner = await requireUser(request, env);
  const db = requireDatabase(env);
  await rateLimit(db, owner, env);
  const usage = await usageSummary(db, owner);
  return json({
    authenticated: true,
    provider_enabled: env.DATAFORSEO_ENABLED === 'true' &&
      Boolean(env.DATAFORSEO_LOGIN && env.DATAFORSEO_PASSWORD && env.DATAFORSEO_MAX_TASK_MICROS &&
        env.DATAFORSEO_DAILY_BUDGET_MICROS),
    provider_test_enabled: providerTestAvailable(env),
    usage
  });
});
