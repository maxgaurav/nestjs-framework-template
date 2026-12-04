import { Controller, Get, Module, Query } from '@nestjs/common';
import { IsString } from 'class-validator';
import { AppModule } from '../../src/app.module.js';
import { PaginationQueryDto } from '../../src/common/dtos/pagination-query.dto.js';
import { UserRepository } from '../../src/repositories/user/user.repository.js';
import type { Page } from '../../src/databases/query/pagination.js';

class ProbeUsersQueryDto extends PaginationQueryDto {
  @IsString()
  domain!: string;
}

/**
 * Test-only paginated index: users of one email domain, by email
 */
@Controller('query-probe')
export class QueryProbeController {
  constructor(private readonly users: UserRepository) {}

  @Get('users')
  public async index(
    @Query() query: ProbeUsersQueryDto,
  ): Promise<Page<string>> {
    const page = await this.users.paginate(
      { email: { $like: `%@${query.domain}` } },
      query,
      { orderBy: { email: 'asc' } },
    );
    return { ...page, items: page.items.map((user) => user.email) };
  }
}

@Module({
  imports: [AppModule],
  controllers: [QueryProbeController],
})
export class QueryProbeModule {}
