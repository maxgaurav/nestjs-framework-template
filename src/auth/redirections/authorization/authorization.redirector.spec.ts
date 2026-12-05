import { AuthorizationRedirector } from './authorization.redirector.js';
import type { UrlBuilderService } from '../../../url-management/services/url-builder/url-builder.service.js';
import type { AuthorizationOutcome } from '../../services/authorization-sign-in/authorization-sign-in.service.js';

describe('AuthorizationRedirector', () => {
  const redirector = new AuthorizationRedirector({
    url: (path: string) => `https://auth.example.com/${path}`,
  } as UrlBuilderService);
  const code = (state: string | undefined) =>
    ({
      kind: 'code',
      challenge: { id: 'c0de', redirect_uri: 'https://app.example.com/cb?x=1' },
      state,
    }) as AuthorizationOutcome;

  it('returns to the client with the code and its state', () => {
    expect(redirector.generateUrl({}, code('s t'))).toEqual(
      'https://app.example.com/cb?x=1&code=c0de&state=s+t',
    );
  });

  it('leaves out a state the client did not send', () => {
    expect(redirector.generateUrl({}, code(undefined))).toEqual(
      'https://app.example.com/cb?x=1&code=c0de',
    );
  });

  it('goes on to the MFA step', () => {
    expect(redirector.generateUrl({}, { kind: 'mfa' })).toEqual(
      'https://auth.example.com/oauth/authorization/mfa',
    );
  });
});
