/** Hosts that may receive codes over plain http: the developer's own machine */
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Schemes that run code or read local data in the browser, never a redirect target */
const FORBIDDEN_SCHEMES = new Set([
  'javascript:',
  'data:',
  'vbscript:',
  'file:',
  'blob:',
  'about:',
]);

/**
 * Why `uri` cannot be registered as a client redirect URI, or `null` when it can:
 * - absolute, without a fragment (RFC 6749 §3.1.2);
 * - `https`, or `http` only on a loopback host (local development);
 * - or a custom scheme for native apps (`com.example.app:/callback`, RFC 8252 §7.1), except the
 *   schemes in FORBIDDEN_SCHEMES.
 */
export const redirectUriProblem = (uri: string): string | null => {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return `"${uri}" is not an absolute URI`;
  }

  if (uri.includes('#')) {
    return `"${uri}" must not contain a fragment`;
  }

  if (url.protocol === 'https:') {
    return url.host ? null : `"${uri}" has no host`;
  }

  if (url.protocol === 'http:') {
    return LOOPBACK_HOSTS.has(url.hostname)
      ? null
      : `"${uri}" must use https (http is only allowed for localhost, 127.0.0.1 and [::1])`;
  }

  if (FORBIDDEN_SCHEMES.has(url.protocol)) {
    return `"${uri}" uses the forbidden scheme ${url.protocol}`;
  }

  return null;
};
