import { IsJSON, IsNotEmpty, MaxLength } from 'class-validator';

/** The passkey button of the authorization page: what `navigator.credentials.get()` returned, as JSON */
export class PasskeySignInDto {
  @IsNotEmpty()
  @IsJSON()
  @MaxLength(16_384)
  public credential!: string;
}
