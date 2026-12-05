/**
 * The CORS origins: `ALLOWED_ORIGINS` plus every active cookie client's origins (read at boot,
 * so a new cookie client needs a restart). Cookie clients send credentials, which must never be
 * allowed for any origin: boot fails when `ALLOWED_ORIGINS` is `*` and a cookie client exists.
 */
export const corsOrigins = (
  configured: string[],
  cookieClientOrigins: string[],
): string[] => {
  if (cookieClientOrigins.length > 0 && configured.includes('*')) {
    throw new Error(
      'ALLOWED_ORIGINS is "*" but cookie clients exist: list the allowed origins explicitly',
    );
  }
  return [...new Set([...configured, ...cookieClientOrigins])];
};
