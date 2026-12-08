import { safeHandler } from '../../../src/server/http.js';
import { gscRoute } from '../../../src/server/gsc/routes.js';

export const onRequest = safeHandler(context => gscRoute(context));
