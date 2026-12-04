import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import type { PageRequest } from '../../databases/query/pagination.js';

/** Largest page a client may ask for */
export const MAX_PAGE_SIZE = 100;

/**
 * `?page=&offset=` of a paginated index. An endpoint's query DTO extends it with its own filters.
 */
export class PaginationQueryDto implements PageRequest {
  @ApiPropertyOptional({ minimum: 1, default: 1, description: '1-based page' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_PAGE_SIZE,
    default: 10,
    description: 'Items per page',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  offset: number = 10;
}
