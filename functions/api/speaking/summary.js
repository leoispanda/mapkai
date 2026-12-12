import { createSummary } from './_summary.js';

// Public, owner-sponsored feedback is available without a visitor account.
export function onRequest({ request, env }) {
  return createSummary(request, env);
}
