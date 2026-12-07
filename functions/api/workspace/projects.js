import { safeHandler } from '../../../src/server/http.js';
import { workspace } from '../../../src/server/workspace.js';

export const onRequestGet = safeHandler(context => workspace(context, 'projects'));
export const onRequestPost = onRequestGet;
export const onRequestDelete = onRequestGet;
