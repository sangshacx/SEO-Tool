import { safeHandler } from '../../../src/server/http.js';
import { handleProvider } from '../../../src/server/provider.js';

export const onRequestPost = safeHandler(context => handleProvider(context));
