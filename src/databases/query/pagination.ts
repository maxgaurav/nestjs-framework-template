/**
 * Which page to read. `offset` is the page size (the template's established query parameter
 * name), not a row offset.
 */
export interface PageRequest {
  /** 1-based */
  page: number;
  /** Items per page */
  offset: number;
}

/**
 * One page of results, the shape `PaginationResource` serialises
 */
export interface Page<T> {
  page: number;
  nextPage: number | null;
  prevPage: number | null;
  /** Items per page */
  offset: number;
  totalItems: number;
  /** Items on this page */
  itemCount: number;
  totalPages: number;
  items: T[];
}

/**
 * The rows to read for a page: `LIMIT offset OFFSET (page - 1) * offset`
 */
export const pageWindow = ({
  page,
  offset,
}: PageRequest): { limit: number; offset: number } => {
  if (!Number.isInteger(page) || page < 1) {
    throw new RangeError(`Invalid page ${page}: pages start at 1`);
  }
  if (!Number.isInteger(offset) || offset < 1) {
    throw new RangeError(`Invalid page size ${offset}`);
  }
  return { limit: offset, offset: (page - 1) * offset };
};

/**
 * A page from the rows read with {@link pageWindow} and the total row count
 */
export const toPage = <T>(
  items: T[],
  totalItems: number,
  { page, offset }: PageRequest,
): Page<T> => {
  const totalPages = Math.ceil(totalItems / offset);
  return {
    page,
    nextPage: page < totalPages ? page + 1 : null,
    prevPage: page > 1 ? Math.min(page - 1, Math.max(totalPages, 1)) : null,
    offset,
    totalItems,
    itemCount: items.length,
    totalPages,
    items,
  };
};
