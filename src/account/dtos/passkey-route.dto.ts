import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/** `DELETE /me/passkeys/:passkeyId` */
export class PasskeyRouteDto {
  @ApiProperty({ description: 'The passkey (credential) id, base64url' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  public passkeyId!: string;
}
