import { ApiProperty } from '@nestjs/swagger';
import { Expose } from 'class-transformer';

/** A new authenticator to add to an app; active once confirmed with one of its codes */
export class MfaEnrollmentResource {
  @ApiProperty({
    description: 'The shared secret, base32, for typing into an app',
  })
  @Expose()
  public secret!: string;

  @ApiProperty({
    description: 'otpauth:// URI, for a QR code',
    example: 'otpauth://totp/Acme:jane%40example.com?secret=…&issuer=Acme',
  })
  @Expose()
  public uri!: string;
}
