import { IsEmail, IsNotEmpty } from 'class-validator';

/** "Email me a sign-in link" on the authorization page's login form */
export class MagicLinkRequestDto {
  @IsNotEmpty()
  @IsEmail()
  public email!: string;
}
