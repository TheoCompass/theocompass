/**
 * The one place that knows where the TheoCompass API lives.
 *
 * `NEXT_PUBLIC_API_URL` is a build-time setting because the browser bundle
 * cannot read server-only environment variables. There is deliberately no
 * implicit `localhost` fallback: a deployment that forgot the variable fails
 * loudly here instead of quietly pointing readers at a machine that happens to
 * be serving the page.
 */

export class ApiConfigError extends Error {
  constructor(variable = "NEXT_PUBLIC_API_URL") {
    super(`${variable} is not set. Add it to the frontend environment before loading data.`);
    this.name = "ApiConfigError";
  }
}

/** The API origin without a trailing slash. Throws when it is not configured. */
export function getApiUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (!configured) {
    throw new ApiConfigError();
  }
  return configured.replace(/\/+$/, "");
}
