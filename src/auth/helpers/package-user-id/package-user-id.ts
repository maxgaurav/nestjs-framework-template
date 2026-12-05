/**
 * `@nestjs/authentication` names users with strings; ours are numeric (`users.id`). Its stores
 * convert at the boundary with these.
 */
export const toPackageUserId = (id: number): string => String(id);

/** The numeric id; throws for anything that is not one of ours */
export const fromPackageUserId = (id: string): number => {
  const value = Number(id);
  if (!/^[1-9][0-9]*$/.test(id) || !Number.isSafeInteger(value)) {
    throw new Error(`Not a user id: ${JSON.stringify(id)}`);
  }
  return value;
};
