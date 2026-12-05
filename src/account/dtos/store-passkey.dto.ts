import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import type { PasskeyRegistrationResponse } from '@nestjs/authentication';

/** Saves the passkey `navigator.credentials.create()` made from `POST /me/passkeys/options` */
export class StorePasskeyDto {
  @ApiProperty({
    description:
      'The PublicKeyCredential as JSON, binary values base64url: { id, rawId, type: "public-key", response: { clientDataJSON, attestationObject, transports } }',
    type: 'object',
    additionalProperties: true,
  })
  @IsObject()
  public credential!: PasskeyRegistrationResponse;

  @ApiPropertyOptional({
    description:
      'Required when two-factor authentication is on (a passkey signs in without it): a current authenticator code or a recovery code',
    example: '123456',
  })
  @IsOptional()
  @IsNotEmpty()
  @IsString()
  @MaxLength(64)
  public code?: string;
}
