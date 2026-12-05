import { ApiProperty } from '@nestjs/swagger';
import { Expose } from 'class-transformer';

/** Shown once: only their hashes are stored */
export class RecoveryCodesResource {
  @ApiProperty({
    type: [String],
    description: 'Each signs in once in place of an authenticator code',
  })
  @Expose()
  public recovery_codes!: string[];
}
