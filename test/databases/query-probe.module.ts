import { Controller, Get, Module, Query } from '@nestjs/common';
import { IsString } from 'class-validator';
import { AppModule } from '../../src/app.module.js';
import { PaginationQueryDto } from '../../src/common/dtos/pagination-query.dto.js';
import { EntityManager } from '@mikro-orm/postgresql';
import { UserEntity } from '../../src/databases/entities/user.entity.js';
import { paginate, type Page } from '../../src/databases/query/pagination.js';

class ProbeUsersQueryDto extends PaginationQueryDto {
  @IsString()
  domain!: string;
}

/**
 * Test-only paginated index: users of one email domain, by email. Calls `paginate` directly, the
 * way a repository's paginated query does.
 */
@Controller('query-probe')
export class QueryProbeController {
  constructor(private readonly em: EntityManager) {}

  @Get('users')
  public async index(
    @Query() query: ProbeUsersQueryDto,
  ): Promise<Page<string>> {
    const page = await paginate(
      this.em,
      UserEntity,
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
