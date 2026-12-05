import { ApiProperty } from '@nestjs/swagger';
import { Expose } from 'class-transformer';

/**
 * WebAuthn `PublicKeyCredentialCreationOptions` as JSON (binary values base64url): pass them to
 * `navigator.credentials.create({ publicKey })` after decoding `challenge`, `user.id` and
 * `excludeCredentials[].id`
 */
export class PasskeyRegistrationOptionsResource {
  @ApiProperty({ example: { id: 'example.com', name: 'Acme' } })
  @Expose()
  public rp!: { id: string; name: string };

  @ApiProperty({
    example: {
      id: 'base64url handle',
      name: 'jane@example.com',
      displayName: 'jane@example.com',
    },
  })
  @Expose()
  public user!: { id: string; name: string; displayName: string };

  @ApiProperty({ description: 'base64url' })
  @Expose()
  public challenge!: string;

  @ApiProperty({ example: [{ type: 'public-key', alg: -7 }] })
  @Expose()
  public pubKeyCredParams!: { type: 'public-key'; alg: number }[];

  @ApiProperty({ description: 'Milliseconds' })
  @Expose()
  public timeout!: number;

  @ApiProperty({ example: 'none' })
  @Expose()
  public attestation!: 'none';

  @ApiProperty({
    description: "The user's passkeys, so the device does not add one twice",
  })
  @Expose()
  public excludeCredentials!: {
    type: 'public-key';
    id: string;
    transports?: string[];
  }[];

  @ApiProperty({
    example: { residentKey: 'required', userVerification: 'required' },
  })
  @Expose()
  public authenticatorSelection!: {
    residentKey: 'required';
    userVerification: 'required' | 'preferred' | 'discouraged';
  };
}
