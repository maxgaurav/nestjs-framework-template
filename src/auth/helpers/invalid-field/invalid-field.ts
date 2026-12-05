import { UnprocessableEntityException } from '@nestjs/common';

/** A 422 for one form field: on web pages it is flashed and the browser goes back to the form */
export const invalidField = (property: string, message: string) =>
  new UnprocessableEntityException([
    { property, constraints: { [property]: message }, children: [] },
  ]);
