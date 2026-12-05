import { IsEmail, IsNotEmpty, IsString, ValidateIf } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TokenGrantTypes } from '../grant-types/grant-type-implementation.js';

const sent = (value: unknown) => value !== null && value !== undefined;

/**
 * A token request (`POST /oauth/token`, RFC 6749 §4.1.3, §6), as JSON or
 * `application/x-www-form-urlencoded`. The client authenticates with HTTP Basic
 * (`client_secret_basic`) or `client_id` / `client_secret` in the body, never both.
 */
export class AccessTokenDto {
  @ApiProperty({ enum: TokenGrantTypes })
  @IsNotEmpty()
  @IsString()
  public grant_type!: TokenGrantTypes;

  @ApiPropertyOptional({
    type: String,
    description:
      'The client. Required unless the client authenticates with HTTP Basic; a public client always sends it',
  })
  @IsNotEmpty()
  @IsString()
  public client_id: string | null = null;

  @ApiPropertyOptional({
    type: String,
    description:
      'A confidential client authenticating in the body (`client_secret_post`). Not with HTTP Basic',
  })
  @ValidateIf(
    (obj: AccessTokenDto) =>
      obj.grant_type === TokenGrantTypes.Password || sent(obj.client_secret),
  )
  @IsNotEmpty()
  @IsString()
  public client_secret: string | null = null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    description: `Required with grant_type ${TokenGrantTypes.AuthorizationCode}: the code from the authorization redirect`,
  })
  @ValidateIf(
    (obj: AccessTokenDto) =>
      obj.grant_type === TokenGrantTypes.AuthorizationCode,
  )
  @IsNotEmpty()
  @IsString()
  public code: string | null = null;

  @ApiPropertyOptional({
    type: String,
    description: `Required with grant_type ${TokenGrantTypes.AuthorizationCode}: the redirect URI the code was issued for`,
  })
  @ValidateIf(
    (obj: AccessTokenDto) =>
      obj.grant_type === TokenGrantTypes.AuthorizationCode,
  )
  @IsNotEmpty()
  @IsString()
  public redirect_uri: string | null = null;

  @ApiPropertyOptional({
    type: String,
    description: `With grant_type ${TokenGrantTypes.AuthorizationCode}, required when the authorization request sent a code_challenge (always for a public client): the PKCE verifier (RFC 7636)`,
  })
  @ValidateIf((obj: AccessTokenDto) => sent(obj.code_verifier))
  @IsString()
  public code_verifier: string | null = null;

  @ApiPropertyOptional({
    type: String,
    description: `Required with grant_type ${TokenGrantTypes.RefreshToken}: the refresh token from an earlier token response`,
  })
  @ValidateIf(
    (obj: AccessTokenDto) => obj.grant_type === TokenGrantTypes.RefreshToken,
  )
  @IsNotEmpty()
  @IsString()
  public refresh_token: string | null = null;

  @ApiPropertyOptional({
    type: String,
    description: `Required with grant_type ${TokenGrantTypes.Password} (deprecated grant, kept for migrating apps)`,
    deprecated: true,
  })
  @ValidateIf(
    (obj: AccessTokenDto) => obj.grant_type === TokenGrantTypes.Password,
  )
  @IsNotEmpty()
  @IsEmail()
  public email: string | null = null;

  @ApiPropertyOptional({
    type: String,
    description: `Required with grant_type ${TokenGrantTypes.Password} (deprecated grant, kept for migrating apps)`,
    deprecated: true,
  })
  @ValidateIf(
    (obj: AccessTokenDto) => obj.grant_type === TokenGrantTypes.Password,
  )
  @IsNotEmpty()
  @IsString()
  public password: string | null = null;
}
