export enum SystemEvents {
  SelfHealthStatus = 'global.self.health-status',
  SampleCommand = 'global.sample',
  UserCreated = 'user.created',
  /** A sign-in link was requested on the authorization page and its row committed */
  MagicLinkRequested = 'auth.magic-link.requested',
}
