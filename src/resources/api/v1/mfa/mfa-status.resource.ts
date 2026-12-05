import { ApiProperty } from '@nestjs/swagger';
import { Expose } from 'class-transformer';

export class MfaStatusResource {
  @ApiProperty({ description: 'An authenticator app is set up and confirmed' })
  @Expose()
  public enabled!: boolean;

  @ApiProperty({ description: 'Unused recovery codes left' })
  @Expose()
  public recovery_codes_remaining!: number;
}
