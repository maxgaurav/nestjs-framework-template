import { Injectable, Scope } from '@nestjs/common';
import { RedirectRouteExecutorInterface } from '../../../interfaces/redirect-route-executor.interface.js';
import { UrlBuilderService } from '../../../url-management/services/url-builder/url-builder.service.js';
import type { AuthorizationOutcome } from '../../services/authorization-sign-in/authorization-sign-in.service.js';

/** After a sign-in step: back to the client with the code, or on to the MFA step */
@Injectable({ scope: Scope.TRANSIENT })
export class AuthorizationRedirector implements RedirectRouteExecutorInterface {
  constructor(private readonly urlBuilder: UrlBuilderService) {}

  generateUrl(_request: unknown, outcome: AuthorizationOutcome): string {
    if (outcome.kind === 'mfa') {
      return this.urlBuilder.url('oauth/authorization/mfa');
    }
    // The redirect URI comes from the code itself, which only ever holds a registered one
    const url = new URL(outcome.challenge.redirect_uri);
    url.searchParams.append('code', outcome.challenge.id);
    // Return the client's opaque state unchanged, when it sent one (RFC 6749 §4.1.2)
    if (outcome.state !== undefined) {
      url.searchParams.append('state', outcome.state);
    }
    return url.toString();
  }
}
