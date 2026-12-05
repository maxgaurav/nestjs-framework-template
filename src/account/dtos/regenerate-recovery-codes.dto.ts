import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/** New recovery codes need a second factor now, not only the access token */
export class RegenerateRecoveryCodesDto {
  @ApiProperty({
    description: 'A current authenticator code, or a recovery code',
    example: '123456',
  })
  @IsNotEmpty()
  @IsString()
  @MaxLength(64)
  public code!: string;
}
