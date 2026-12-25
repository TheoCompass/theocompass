# Cloudflare Workers — TheoCompass API

Cloudflare Workers APIs and limits change: consult current official docs
(https://developers.cloudflare.com/workers/) before Workers, KV, R2, D1,
Durable Objects, Queues, Vectorize, AI, or Agents SDK work. Limits:
https://developers.cloudflare.com/workers/platform/limits/

Commands: `npx wrangler dev` (local), `npx wrangler deploy`, and
`npx wrangler types`. Run `wrangler types` after changing bindings in
`wrangler.jsonc`. Error 1102 means CPU/memory exceeded; see the limits page.
Other errors: https://developers.cloudflare.com/workers/observability/errors/
