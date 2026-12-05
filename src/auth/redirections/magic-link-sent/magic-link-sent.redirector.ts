import { Injectable, Scope } from '@nestjs/common';
import { RedirectRouteExecutorInterface } from '../../../interfaces/redirect-route-executor.interface.js';
import { UrlBuilderService } from '../../../url-management/services/url-builder/url-builder.service.js';

/** After a sign-in link was asked for: the "check your email" page */
@Injectable({ scope: Scope.TRANSIENT })
export class MagicLinkSentRedirector implements RedirectRouteExecutorInterface {
  constructor(private readonly urlBuilder: UrlBuilderService) {}

  generateUrl(): string {
    return this.urlBuilder.url('oauth/authorization/magic-link');
  }
}
