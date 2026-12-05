import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { AccessTokenGuard } from '../../../auth/guards/access-token/access-token.guard.js';
import { AuthUser } from '../../../auth/decorators/auth-user.decorator.js';
import { ResourceConversionInterceptor } from '../../../common/interceptors/resource-conversion/resource-conversion.interceptor.js';
import { ResourceMap } from '../../../common/decorators/resource-map.decorator.js';
import type { UserEntity } from '../../../databases/entities/user.entity.js';
import { AccountMfaService } from '../../services/account-mfa/account-mfa.service.js';
import { ConfirmMfaDto } from '../../dtos/confirm-mfa.dto.js';
import { DisableMfaDto } from '../../dtos/disable-mfa.dto.js';
import { RegenerateRecoveryCodesDto } from '../../dtos/regenerate-recovery-codes.dto.js';
import { MfaStatusResource } from '../../../resources/api/v1/mfa/mfa-status.resource.js';
import { MfaEnrollmentResource } from '../../../resources/api/v1/mfa/mfa-enrollment.resource.js';
import { RecoveryCodesResource } from '../../../resources/api/v1/mfa/recovery-codes.resource.js';

/**
 * The signed-in user's two-factor authentication. No TransactionInterceptor: each MFA write is
 * one statement committed at once, so a refused code still counts towards the lockout.
 */
@ApiTags('Account')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard)
@UseInterceptors(ResourceConversionInterceptor)
@Controller({ path: 'me/mfa', version: ['1'] })
export class MfaController {
  constructor(private readonly accountMfa: AccountMfaService) {}

  @ApiOkResponse({ type: MfaStatusResource })
  @ResourceMap(MfaStatusResource)
  @Get()
  public show(@AuthUser() user: UserEntity) {
    return this.accountMfa.status(user);
  }

  @ApiCreatedResponse({ type: MfaEnrollmentResource })
  @ApiConflictResponse({
    description: 'Two-factor authentication is already on',
  })
  @ResourceMap(MfaEnrollmentResource)
  @Post()
  public store(@AuthUser() user: UserEntity) {
    return this.accountMfa.enroll(user);
  }

  @ApiOkResponse({ type: RecoveryCodesResource })
  @ApiUnprocessableEntityResponse({ description: 'The code is not valid' })
  @ResourceMap(RecoveryCodesResource)
  @HttpCode(HttpStatus.OK)
  @Post('confirm')
  public confirm(
    @AuthUser() user: UserEntity,
    @Body() { code }: ConfirmMfaDto,
  ) {
    return this.accountMfa.confirm(user, code);
  }

  @ApiCreatedResponse({ type: RecoveryCodesResource })
  @ApiUnprocessableEntityResponse({ description: 'The code is not valid' })
  @ResourceMap(RecoveryCodesResource)
  @Post('recovery-codes')
  public regenerateRecoveryCodes(
    @AuthUser() user: UserEntity,
    @Body() { code }: RegenerateRecoveryCodesDto,
  ) {
    return this.accountMfa.regenerateRecoveryCodes(user, code);
  }

  @ApiNoContentResponse({ description: 'Two-factor authentication is off' })
  @ApiUnprocessableEntityResponse({ description: 'The code is not valid' })
  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete()
  public async destroy(
    @AuthUser() user: UserEntity,
    @Body() { code }: DisableMfaDto,
  ): Promise<void> {
    await this.accountMfa.disable(user, code);
  }
}
