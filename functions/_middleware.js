import { safeHandler } from '../src/server/http.js';
import { METADATA_PATH, protectedResource } from '../src/server/integration/routes.js';

const metadata = safeHandler(protectedResource);

export function onRequest(context) {
  if (new URL(context.request.url).pathname === METADATA_PATH) return metadata(context);
  return context.next();
}
