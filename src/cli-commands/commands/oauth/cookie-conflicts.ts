import type { ClientRepository } from '../../../repositories/client/client.repository.js';

/**
 * Fails when another active cookie client already has one of these origins or this slug: an
 * origin must identify one cookie client, and a slug names one client's cookies
 */
export const assertNoCookieConflicts = async (
  clientRepo: ClientRepository,
  origins: string[],
  cookieSlug: string | null,
  exceptId: string | null = null,
): Promise<void> => {
  if (origins.length === 0 && cookieSlug === null) {
    return;
  }
  const conflicts = await clientRepo.findCookieConflicts(
    origins,
    cookieSlug,
    exceptId,
  );
  if (conflicts.length > 0) {
    throw new Error(
      `Origin or cookie slug already used by cookie client(s): ${conflicts
        .map((client) => `${client.name} (${client.id})`)
        .join(', ')}`,
    );
  }
};
