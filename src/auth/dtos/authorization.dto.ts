import {
  Allow,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsNotIn,
  IsString,
  IsUUID,
  ValidateIf,
} from 'class-validator';
import { GrantTypes } from '../grant-types/grant-type-implementation.js';
import { ClientIdExists } from '../validators/client-id-exists/client-id-exists.validator.js';
import { RedirectUriRegistered } from '../validators/redirect-uri-registered/redirect-uri-registered.validator.js';

export class AuthorizationDto {
  @IsNotEmpty()
  @IsEnum(GrantTypes)
  @IsNotIn([GrantTypes.ImplicitPassword, GrantTypes.RefreshToken])
  public grant_type!: GrantTypes;

  @IsNotEmpty()
  @IsUUID()
  @ClientIdExists()
  public client_id!: string;

  @ValidateIf((obj: AuthorizationDto) => obj?.grant_type === GrantTypes.PKCE)
  @IsNotEmpty()
  @IsString()
  public code_challenge: string | null = null;

  @ValidateIf((obj: AuthorizationDto) => obj?.grant_type === GrantTypes.PKCE)
  @IsNotEmpty()
  @IsString()
  @IsIn(['sha512', 'sha256'])
  public algorithm: 'sha512' | 'sha526' | null = null;

  // Exactly one of the client's registered redirect URIs. Not @IsUrl: native apps register
  // custom schemes (com.example.app:/callback), and the exact match is stricter anyway.
  @IsNotEmpty()
  @IsString()
  @RedirectUriRegistered()
  public redirect_url!: string;

  @Allow()
  public state?: any;
}
