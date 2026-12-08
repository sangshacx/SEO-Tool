import { safeHandler } from '../../src/server/http.js';
import { mcpRoute } from '../../src/server/integration/routes.js';

export const onRequest = safeHandler(context => mcpRoute(context));
