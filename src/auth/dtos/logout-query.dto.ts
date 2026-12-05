import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';

export class LogoutQueryDto {
  @ApiPropertyOptional({
    enum: ['0', '1'],
    description: '1: revoke every token of the user, in every app',
  })
  @IsOptional()
  @IsIn(['0', '1'])
  public everywhere?: '0' | '1';
}
