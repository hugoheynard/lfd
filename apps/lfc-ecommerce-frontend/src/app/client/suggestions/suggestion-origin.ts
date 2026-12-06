import type { SuggestionReason } from '@lfd/shop-contracts';

import type { AudienceOrigin } from '../audience/product-audience-queue';

/**
 * **D'où vient une suggestion, pour ses compteurs** : le décidé compte sous
 * `staff`, à l'id de sa règle (`suggestions-du-staff.md` §8.1) ; le calculé
 * sous `data`, à son genre (`bought_with`, et pour les habituels d'un pro
 * `weekly_rhythm` ou `frequent`) — une ligne par source et par
 * genre, jamais par client.
 */
export function suggestionOrigin(reason: SuggestionReason): AudienceOrigin {
  return reason.source === 'staff'
    ? { source: 'staff', placement: reason.ruleId }
    : { source: 'data', placement: reason.kind };
}
