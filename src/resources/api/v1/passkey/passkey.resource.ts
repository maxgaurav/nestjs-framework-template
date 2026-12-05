import { ApiProperty } from '@nestjs/swagger';
import { Expose } from 'class-transformer';
import { DateResource } from '../../../date-resource.js';

export class PasskeyResource extends DateResource {
  @ApiProperty({ description: 'The credential id, base64url' })
  @Expose()
  public id!: string;

  @ApiProperty({
    type: [String],
    description: 'How the browser reaches it (usb, internal, hybrid…)',
  })
  @Expose()
  public transports!: string[];

  @ApiProperty({ type: Date, nullable: true })
  @Expose()
  public last_used_at!: Date | null;
}
