/** `http://127.0.0.1[:port]…` or `http://[::1][:port]…`: the port, and everything around it */
const LOOPBACK_IP = /^http:\/\/(127\.0\.0\.1|\[::1\])(?::\d{1,5})?([/?].*)?$/;

/** The URI without its port, when it is a loopback IP redirect; null otherwise */
const loopbackKey = (uri: string): string | null => {
  const match = LOOPBACK_IP.exec(uri);
  return match ? `http://${match[1]}${match[2] ?? ''}` : null;
};

/**
 * Whether `requested` is one of the client's registered redirect URIs: an **exact** string match
 * (RFC 6749 §3.1.2, RFC 9700 §4.1), except that for loopback IP redirects
 * (`http://127.0.0.1` and `http://[::1]`) the port is ignored, since a native app listens on
 * whatever port is free (RFC 8252 §7.3). Path and query still match exactly; `localhost` gets
 * no exception (RFC 8252 §8.3: use the IP literal).
 */
export const redirectUriMatches = (
  registered: readonly string[],
  requested: string,
): boolean => {
  if (registered.includes(requested)) {
    return true;
  }
  const key = loopbackKey(requested);
  return key !== null && registered.some((uri) => loopbackKey(uri) === key);
};
