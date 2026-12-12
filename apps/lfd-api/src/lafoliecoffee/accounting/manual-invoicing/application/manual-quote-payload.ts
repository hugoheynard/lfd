import type { ManualQuoteDetailView } from "@lfd/backoffice-contracts";

import type { ManualQuoteState } from "../domain/entities/manual-quote.js";

/**
 * **La saisie d'un devis telle qu'elle est gardée** — pour la modifier, la
 * dupliquer et l'afficher : l'acheteur y est un client ou un ponctuel déjà
 * créé, la validité y est toujours posée.
 */
export function manualQuotePayloadOf(quote: ManualQuoteState): ManualQuoteDetailView["payload"] {
  return {
    legalEntityId: quote.legalEntityId,
    activityId: quote.activityId,
    buyer: quote.buyer,
    deliveredOn: quote.deliveredOn,
    ...(quote.deliveredUntil === quote.deliveredOn ? {} : { deliveredUntil: quote.deliveredUntil }),
    ...(quote.deliveryAddressLines.length === 0
      ? {}
      : { deliveryAddressLines: [...quote.deliveryAddressLines] }),
    payment: { choice: quote.payment },
    validUntil: quote.validUntil,
    ...quote.entry,
  };
}
