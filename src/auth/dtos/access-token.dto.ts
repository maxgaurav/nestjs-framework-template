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
  @IsUUID(4)
  public client_id: string | null = null;

  @ApiProperty({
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
    required: false,
    description: `Required with grant_type ${GrantTypes.PKCE}`,
  })
  @ValidateIf((obj: AccessTokenDto) => obj.grant_type === GrantTypes.PKCE)
  @IsNotEmpty()
  @IsString()
  public code_verifier: string | null = null;

  @ApiProperty({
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
    required: false,
    description: `Required with grant_type ${GrantTypes.RefreshToken}: the refresh token from an earlier token response`,
  })
  @ValidateIf(
    (obj: AccessTokenDto) => obj.grant_type === GrantTypes.RefreshToken,
  )
  @IsNotEmpty()
  @IsString()
  public refresh_token: string | null = null;
}
