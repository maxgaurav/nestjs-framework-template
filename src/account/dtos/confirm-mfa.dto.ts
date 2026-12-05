import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches } from 'class-validator';

/** Activates the authenticator started with `POST /me/mfa` */
export class ConfirmMfaDto {
  @ApiProperty({
    description: 'A code from the new authenticator app',
    example: '123456',
  })
  @IsNotEmpty()
  @IsString()
  @Matches(/^\d{6}$/, { message: 'code must be the 6 digits the app shows' })
  public code!: string;
}
