import type { JournalFactType } from '@lfd/backoffice-contracts/journal-facts';

import type { Noun, Phrase } from '../phrase';

import { onSubject } from './referential-support';

/**
 * **Folie Event** (`documentation/folie-event/plan-e1.md`). La phrase nomme le
 * geste et la personne ; la société passe au détail.
 */
const MANAGER: Noun = { the: 'à', a: 'à une personne' };

export const FOLIE_EVENT_PHRASES = {
  'folie_event_company_access.granted': onSubject('a ouvert une société de Folie Event', MANAGER),
  'folie_event_company_access.revoked': onSubject('a retiré une société de Folie Event', MANAGER),
} as const satisfies Partial<Record<JournalFactType, Phrase>>;
