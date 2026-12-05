import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { AccessTokenGuard } from '../../../auth/guards/access-token/access-token.guard.js';
import { AuthUser } from '../../../auth/decorators/auth-user.decorator.js';
import { ResourceConversionInterceptor } from '../../../common/interceptors/resource-conversion/resource-conversion.interceptor.js';
import { ResourceMap } from '../../../common/decorators/resource-map.decorator.js';
import type { UserEntity } from '../../../databases/entities/user.entity.js';
import { AccountPasskeysService } from '../../services/account-passkeys/account-passkeys.service.js';
import { StorePasskeyDto } from '../../dtos/store-passkey.dto.js';
import { PasskeyRouteDto } from '../../dtos/passkey-route.dto.js';
import { PasskeyResource } from '../../../resources/api/v1/passkey/passkey.resource.js';
import { PasskeyRegistrationOptionsResource } from '../../../resources/api/v1/passkey/passkey-registration-options.resource.js';

/**
 * The signed-in user's passkeys. Registering is two calls: options for
 * `navigator.credentials.create()`, then the credential it made. The page calling them must be
 * one of PASSKEY_ORIGINS, under PASSKEY_RP_ID.
 */
@ApiTags('Account')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard)
@UseInterceptors(ResourceConversionInterceptor)
@ResourceMap(PasskeyResource)
@Controller({ path: 'me/passkeys', version: ['1'] })
export class PasskeysController {
  constructor(private readonly accountPasskeys: AccountPasskeysService) {}

  @ApiOkResponse({ type: [PasskeyResource] })
  @Get()
  public index(@AuthUser() user: UserEntity) {
    return this.accountPasskeys.list(user);
  }

  @ApiOkResponse({ type: PasskeyRegistrationOptionsResource })
  @ResourceMap(PasskeyRegistrationOptionsResource)
  @HttpCode(HttpStatus.OK)
  @Post('options')
  public options(@AuthUser() user: UserEntity) {
    return this.accountPasskeys.registrationOptions(user);
  }

  @ApiCreatedResponse({ type: PasskeyResource })
  @ApiUnprocessableEntityResponse({
    description:
      'The passkey was not accepted, or the MFA code is missing or wrong',
  })
  @Post()
  public store(@AuthUser() user: UserEntity, @Body() dto: StorePasskeyDto) {
    return this.accountPasskeys.store(user, dto);
  }

  @ApiNoContentResponse()
  @ApiNotFoundResponse()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete(':passkeyId')
  public async destroy(
    @AuthUser() user: UserEntity,
    @Param() { passkeyId }: PasskeyRouteDto,
  ): Promise<void> {
    await this.accountPasskeys.remove(user, passkeyId);
  }
}
