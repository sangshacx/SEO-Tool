import { safeHandler } from '../../../src/server/http.js';
import { workspace } from '../../../src/server/workspace.js';

export const onRequestGet = safeHandler(context => workspace(context, 'history'));
