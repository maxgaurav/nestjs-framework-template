import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Module,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AppModule } from '../../src/app.module.js';
import { AccessTokenGuard } from '../../src/auth/guards/access-token/access-token.guard.js';
import { AuthUser } from '../../src/auth/decorators/auth-user.decorator.js';
import type { UserEntity } from '../../src/databases/entities/user.entity.js';

/** Test-only API route behind the bearer access token guard */
@Controller('bearer-probe')
export class BearerProbeController {
  @UseGuards(AccessTokenGuard)
  @Get('me')
  public me(@AuthUser() user: UserEntity): { id: number } {
    return { id: user.id };
  }

  /** A state-changing route: cookie requests must be JSON */
  @UseGuards(AccessTokenGuard)
  @HttpCode(HttpStatus.OK)
  @Post('me')
  public change(@AuthUser() user: UserEntity): { id: number } {
    return { id: user.id };
  }
}

@Module({
  imports: [AppModule],
  controllers: [BearerProbeController],
})
export class BearerProbeModule {}
