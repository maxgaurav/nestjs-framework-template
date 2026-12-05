import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/** Turning MFA off needs a second factor now, not only the access token */
export class DisableMfaDto {
  @ApiProperty({
    description: 'A current authenticator code, or a recovery code',
    example: '123456',
  })
  @IsNotEmpty()
  @IsString()
  @MaxLength(64)
  public code!: string;
}
