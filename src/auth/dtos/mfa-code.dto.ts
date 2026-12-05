import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/** The MFA step of the authorization page: a code from the authenticator, or a recovery code */
export class MfaCodeDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(64)
  public code!: string;
}
