import { safeHandler } from '../../../../src/server/http.js';
import { restRoute } from '../../../../src/server/integration/routes.js';

export const onRequest = safeHandler(context => restRoute(context));
