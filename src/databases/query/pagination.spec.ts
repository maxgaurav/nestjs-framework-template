import { pageWindow, toPage } from './pagination.js';

describe('pagination', () => {
  const rows = (count: number) => Array.from({ length: count }, (_, i) => i);

  it('reads the window of a page', () => {
    expect(pageWindow({ page: 1, offset: 10 })).toEqual({
      limit: 10,
      offset: 0,
    });
    expect(pageWindow({ page: 3, offset: 10 })).toEqual({
      limit: 10,
      offset: 20,
    });
  });

  it.each([
    { page: 0, offset: 10 },
    { page: 1.5, offset: 10 },
    { page: 1, offset: 0 },
  ])('refuses an invalid request %o', (request) => {
    expect(() => pageWindow(request)).toThrow(RangeError);
  });

  it('describes the first page', () => {
    expect(toPage(rows(10), 25, { page: 1, offset: 10 })).toEqual({
      page: 1,
      nextPage: 2,
      prevPage: null,
      offset: 10,
      totalItems: 25,
      itemCount: 10,
      totalPages: 3,
      items: rows(10),
    });
  });

  it('describes a middle page', () => {
    expect(toPage(rows(10), 25, { page: 2, offset: 10 })).toEqual(
      expect.objectContaining({ nextPage: 3, prevPage: 1, itemCount: 10 }),
    );
  });

  it('describes the last, partial page', () => {
    expect(toPage(rows(5), 25, { page: 3, offset: 10 })).toEqual(
      expect.objectContaining({
        nextPage: null,
        prevPage: 2,
        itemCount: 5,
        totalPages: 3,
      }),
    );
  });

  it('describes an empty result', () => {
    expect(toPage([], 0, { page: 1, offset: 10 })).toEqual({
      page: 1,
      nextPage: null,
      prevPage: null,
      offset: 10,
      totalItems: 0,
      itemCount: 0,
      totalPages: 0,
      items: [],
    });
  });

  it('points a page past the end back to the last page', () => {
    expect(toPage([], 25, { page: 7, offset: 10 })).toEqual(
      expect.objectContaining({ nextPage: null, prevPage: 3, itemCount: 0 }),
    );
  });
});
