import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsString,
  IsUUID,
  ValidateIf,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { GrantTypes } from '../grant-types/grant-type-implementation.js';

export class AccessTokenDto {
  @ApiProperty({
    // `string | null` erases to Object: name the type for the OpenAPI document
    type: String,
    description: `Required with grant_type ${GrantTypes.ImplicitPassword} (deprecated grant, kept for migrating apps)`,
    required: false,
    deprecated: true,
  })
  @ValidateIf(
    (obj: AccessTokenDto) => obj.grant_type === GrantTypes.ImplicitPassword,
  )
  @IsNotEmpty()
  @IsEmail()
  public email: string | null = null;

  @ApiProperty({
    // `string | null` erases to Object: name the type for the OpenAPI document
    type: String,
    required: false,
    description: `Required with grant_type ${GrantTypes.ImplicitPassword} (deprecated grant, kept for migrating apps)`,
    deprecated: true,
  })
  @ValidateIf(
    (obj: AccessTokenDto) => obj.grant_type === GrantTypes.ImplicitPassword,
  )
  @IsNotEmpty()
  @IsString()
  public password: string | null = null;

  @ApiProperty({
    // `string | null` erases to Object: name the type for the OpenAPI document
    type: String,
    description: `Required with grant_type ${GrantTypes.ImplicitPassword}, ${GrantTypes.AuthorizationCode}, ${GrantTypes.RefreshToken}. Optional with ${GrantTypes.PKCE}: when sent, it must be the client the code was issued to`,
    required: false,
  })
  @ValidateIf(
    (obj: AccessTokenDto) =>
      obj.grant_type === GrantTypes.ImplicitPassword ||
      obj.grant_type === GrantTypes.AuthorizationCode ||
      obj.grant_type === GrantTypes.RefreshToken ||
      (obj.grant_type === GrantTypes.PKCE &&
        obj.client_id !== null &&
        obj.client_id !== undefined),
  )
  @IsNotEmpty()
  @IsString()
  @IsUUID(4)
  public client_id: string | null = null;

  @ApiProperty({
    // `string | null` erases to Object: name the type for the OpenAPI document
    type: String,
    description: `Required with grant_type ${GrantTypes.ImplicitPassword}, ${GrantTypes.AuthorizationCode}, ${GrantTypes.RefreshToken}`,
    required: false,
  })
  @ValidateIf(
    (obj: AccessTokenDto) =>
      obj.grant_type === GrantTypes.ImplicitPassword ||
      obj.grant_type === GrantTypes.AuthorizationCode ||
      obj.grant_type === GrantTypes.RefreshToken,
  )
  @IsNotEmpty()
  @IsString()
  public client_secret: string | null = null;

  @ApiProperty({ enum: GrantTypes })
  @IsNotEmpty()
  @IsEnum(GrantTypes)
  public grant_type!: GrantTypes;

  @ApiProperty({
    // `string | null` erases to Object: name the type for the OpenAPI document
    type: String,
    required: false,
    description: `Required with grant_type ${GrantTypes.PKCE}`,
  })
  @ValidateIf((obj: AccessTokenDto) => obj.grant_type === GrantTypes.PKCE)
  @IsNotEmpty()
  @IsString()
  public code_verifier: string | null = null;

  @ApiProperty({
    // `string | null` erases to Object: name the type for the OpenAPI document
    type: String,
    required: false,
    description: `Required with grant_type ${GrantTypes.PKCE}, ${GrantTypes.AuthorizationCode}`,
  })
  @ValidateIf(
    (obj: AccessTokenDto) =>
      obj.grant_type === GrantTypes.PKCE ||
      obj.grant_type === GrantTypes.AuthorizationCode,
  )
  @IsNotEmpty()
  @IsUUID(4)
  public code: string | null = null;

  @ApiProperty({
    // `string | null` erases to Object: name the type for the OpenAPI document
    type: String,
    required: false,
    description: `Required with grant_type ${GrantTypes.RefreshToken}: the refresh token from an earlier token response`,
  })
  @ValidateIf(
    (obj: AccessTokenDto) => obj.grant_type === GrantTypes.RefreshToken,
  )
  @IsNotEmpty()
  @IsString()
  public refresh_token: string | null = null;

  @ApiProperty({
    // `string | null` erases to Object: name the type for the OpenAPI document
    type: String,
    required: false,
    description: `Optional with grant_type ${GrantTypes.AuthorizationCode}: when sent, it must be the redirect URI the code was issued for. \`redirect_uri\` is the same value under its standard name`,
  })
  @ValidateIf(
    (obj: AccessTokenDto) =>
      obj.redirect_url !== null && obj.redirect_url !== undefined,
  )
  @IsString()
  public redirect_url: string | null = null;

  @ApiProperty({
    // `string | null` erases to Object: name the type for the OpenAPI document
    type: String,
    required: false,
    description: `Standard name of redirect_url (RFC 6749 §4.1.3); takes precedence when both are sent`,
  })
  @ValidateIf(
    (obj: AccessTokenDto) =>
      obj.redirect_uri !== null && obj.redirect_uri !== undefined,
  )
  @IsString()
  public redirect_uri: string | null = null;
}
