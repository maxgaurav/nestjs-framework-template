import { clientCredentials } from './client-credentials.js';
import { OAuthError } from '../../errors/oauth-error/oauth.error.js';

const basic = (id: string, secret: string) =>
  `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`;

/** The OAuth error code a call fails with */
const errorOf = (call: () => unknown) => {
  try {
    call();
  } catch (error) {
    return error instanceof OAuthError
      ? { error: error.error, basic: error.basicAuthentication }
      : error;
  }
  return null;
};

describe('clientCredentials', () => {
  it('reads client_id and client_secret from the body', () => {
    expect(
      clientCredentials(undefined, { client_id: 'id', client_secret: 's' }),
    ).toEqual({ clientId: 'id', clientSecret: 's', basic: false });
  });

  it('reads a public client: an id and no secret', () => {
    expect(clientCredentials(undefined, { client_id: 'id' })).toEqual({
      clientId: 'id',
      clientSecret: null,
      basic: false,
    });
  });

  it('reads HTTP Basic, form-decoding both parts (RFC 6749 §2.3.1)', () => {
    expect(clientCredentials(basic('my%20id', 'a%3Ab+c'), {})).toEqual({
      clientId: 'my id',
      clientSecret: 'a:b c',
      basic: true,
    });
  });

  it('accepts a body client_id equal to the Basic one', () => {
    expect(clientCredentials(basic('id', 's'), { client_id: 'id' })).toEqual({
      clientId: 'id',
      clientSecret: 's',
      basic: true,
    });
  });

  it('refuses both methods at once', () => {
    expect(
      errorOf(() =>
        clientCredentials(basic('id', 's'), { client_secret: 's' }),
      ),
    ).toEqual({ error: 'invalid_request', basic: false });
  });

  it('refuses a body client_id that differs from the Basic one', () => {
    expect(
      errorOf(() =>
        clientCredentials(basic('id', 's'), { client_id: 'other' }),
      ),
    ).toEqual({ error: 'invalid_request', basic: false });
  });

  it.each([
    'Bearer abc',
    'Basic',
    `Basic ${Buffer.from('no-separator').toString('base64')}`,
    basic('', 'secret'),
    basic('id', ''),
    basic('%E0%A4%A', 'secret'),
  ])('refuses malformed credentials %j as invalid_client', (header) => {
    expect(errorOf(() => clientCredentials(header, {}))).toEqual({
      error: 'invalid_client',
      basic: true,
    });
  });
});
