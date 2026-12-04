import type { EntityClass } from '@mikro-orm/core';

/**
 * Every entity of the default connection. Registration is explicit: discovery by folder glob
 * would load files with require(), which cannot load ES modules.
 */
export const DefaultConnectionEntities: EntityClass<object>[] = [];
