/** Where a client's tokens go */
export enum TokenDelivery {
  /** In the token response body (native apps, servers) */
  Body = 'body',
  /** In HttpOnly cookies, never readable by JavaScript (SPAs on our subdomains) */
  Cookie = 'cookie',
}

/** A cookie client's slug: names its cookies */
export const COOKIE_SLUG = /^[a-z0-9-]{1,20}$/;

/** The access token cookie: sent with every request to the API host */
export const accessCookieName = (slug: string) => `__Host-at-${slug}`;

/** The refresh token cookie: only sent to the token endpoint */
export const refreshCookieName = (slug: string) => `__Secure-rt-${slug}`;

/** Path of the refresh token cookie */
export const REFRESH_COOKIE_PATH = '/oauth/token';

/**
 * Whether a value is an origin a cookie client may register: `https://host[:port]`, or
 * `http://localhost:port` for development; nothing after the authority
 */
export const isRegistrableOrigin = (value: string): boolean => {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  const secure =
    url.protocol === 'https:' ||
    (url.protocol === 'http:' && url.hostname === 'localhost');
  // `origin` drops a default port and any path, so a match means nothing else was given
  return secure && url.origin === value && url.username === '';
};

/**
 * The cookies of a `Cookie` header (RFC 6265 §5.4), first value wins. Enough for the token
 * cookies this server sets itself; values are not decoded (they are JWTs).
 */
export const parseCookies = (
  header: string | undefined,
): Map<string, string> => {
  const cookies = new Map<string, string>();
  for (const pair of (header ?? '').split(';')) {
    const separator = pair.indexOf('=');
    const name = separator < 0 ? '' : pair.slice(0, separator).trim();
    if (name !== '' && !cookies.has(name)) {
      cookies.set(name, pair.slice(separator + 1).trim());
    }
  }
  return cookies;
};
