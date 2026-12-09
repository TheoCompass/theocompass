/**
 * Configuration and credential resolution for theocompass-d1-schema.
 *
 * Exactly two environment variables carry the Cloudflare credentials:
 * `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_D1_TOKEN`. Neither is ever read from
 * plugin config, so a profile patch cannot accidentally persist a secret. The
 * only config field is `databaseId`.
 *
 * @module theocompass-d1-schema/config
 */

/** D1 database ids are UUIDs. */
const DATABASE_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Cloudflare account ids are 32 hex characters. */
const ACCOUNT_ID_RE = /^[0-9a-f]{32}$/i;

/** Printable ASCII only: a token containing whitespace is a paste error, never sent. */
const TOKEN_RE = /^[\x21-\x7E]+$/;

/**
 * Resolve the one config field this plugin requires.
 *
 * Called from `apply`, so a missing or malformed id fails plugin activation
 * loudly instead of registering tools that cannot work.
 *
 * @param {unknown} config The plugin row's config object.
 * @returns {string} The lower-case database UUID.
 */
export function resolveDatabaseId(config) {
  const cfg = typeof config === 'object' && config !== null ? config : {};
  const raw = typeof cfg.databaseId === 'string' ? cfg.databaseId.trim() : '';
  if (raw === '') {
    throw new Error(
      'theocompass-d1-schema: config.databaseId is required (the D1 database UUID). ' +
        'Set it in the plugin row config, e.g. { databaseId: "00000000-0000-0000-0000-000000000000" }.',
    );
  }
  if (!DATABASE_ID_RE.test(raw)) {
    throw new Error(
      'theocompass-d1-schema: config.databaseId is not a D1 database UUID: "' +
        raw +
        '".',
    );
  }
  return raw.toLowerCase();
}

/**
 * Resolve both credentials from the environment at call time.
 *
 * The token is returned to the HTTP client only; error messages never include
 * it. `env` is injectable so tests do not need to mutate `process.env`.
 *
 * @param {Record<string, string | undefined>} [env] Environment source.
 * @returns {{ accountId: string, token: string }} Credentials.
 */
export function resolveCredentials(env = process.env) {
  const account = typeof env.CLOUDFLARE_ACCOUNT_ID === 'string' ? env.CLOUDFLARE_ACCOUNT_ID.trim() : '';
  if (account === '') {
    throw new Error(
      'theocompass-d1-schema: CLOUDFLARE_ACCOUNT_ID is not set. ' +
        'Set it to the 32-hex Cloudflare account id in the environment that launches the harness.',
    );
  }
  if (!ACCOUNT_ID_RE.test(account)) {
    throw new Error(
      'theocompass-d1-schema: CLOUDFLARE_ACCOUNT_ID is not a 32-hex Cloudflare account id.',
    );
  }

  const token = typeof env.CLOUDFLARE_D1_TOKEN === 'string' ? env.CLOUDFLARE_D1_TOKEN.trim() : '';
  if (token === '') {
    throw new Error(
      'theocompass-d1-schema: CLOUDFLARE_D1_TOKEN is not set. ' +
        'Set it to a Cloudflare API token that can read the D1 database.',
    );
  }
  if (!TOKEN_RE.test(token)) {
    throw new Error(
      'theocompass-d1-schema: CLOUDFLARE_D1_TOKEN contains whitespace or control characters; check the value.',
    );
  }

  return { accountId: account, token };
}
