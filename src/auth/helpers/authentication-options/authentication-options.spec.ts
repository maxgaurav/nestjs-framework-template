import { authenticationOptions } from './authentication-options.js';

const mfa = { encryptionKeys: ['k'.repeat(32)], issuer: 'Acme' };

describe('authenticationOptions', () => {
  it('defaults the passkey relying party to the authorization server', () => {
    const options = authenticationOptions(
      { url: 'https://api.example.com:8443/base' },
      mfa,
      { rpId: null, rpName: 'Acme', origins: [] },
    );
    expect(options.passkey).toMatchObject({
      rpId: 'api.example.com',
      origins: ['https://api.example.com:8443'],
      userVerification: 'required',
    });
    expect(options.mfa).toMatchObject({
      encryption: { keys: mfa.encryptionKeys },
      issuer: 'Acme',
    });
  });

  it('keeps a configured parent domain and origins', () => {
    const options = authenticationOptions(
      { url: 'https://api.example.com' },
      mfa,
      {
        rpId: 'example.com',
        rpName: 'Acme',
        origins: ['https://api.example.com', 'https://app.example.com'],
      },
    );
    expect(options.passkey).toMatchObject({
      rpId: 'example.com',
      origins: ['https://api.example.com', 'https://app.example.com'],
    });
  });

  it('configures nothing but MFA and passkeys', () => {
    const options = authenticationOptions(
      { url: 'http://localhost:3000' },
      mfa,
      {
        rpId: null,
        rpName: 'Acme',
        origins: [],
      },
    );
    expect(Object.keys(options).sort()).toEqual(['mfa', 'passkey']);
  });
});
