import type { AdminPlaceOrderPayload, BudgetCommitmentRequirementsView } from '@lfd/contracts';

import {
  budgetCommitmentPayloadOf,
  commitmentOnQuote,
  commitmentStandingOf,
  proposedCommitmentNumber,
} from '../../budget-commitment';
import { externalOrderNumberPayloadOf } from '../../external-order-number';
import { separateInvoicePayloadOf } from '../../separate-invoice';
import { plannedColumnPayloadOf } from '../draft-payload';
import type { DraftStore } from '../draft.store';
import { itemLimitReasonPayloadOf } from '../item-limits';

/** Ce que la société permet ou exige, à la passation. */
export interface PlacedOnlyTerms {
  readonly payerIsPublic: boolean;
  readonly payerIsInHouse: boolean;
  readonly commitmentRequirements: BudgetCommitmentRequirementsView | null;
  readonly externalOrderNumberAccepted: boolean;
}

/**
 * **Ce qui ne part qu'avec la passation d'un pro**, jamais avec l'estimation : elle n'en
 * dépend pas, et se redemanderait à chaque caractère tapé.
 */
export function placedOnlyPayloadOf(
  draft: DraftStore,
  terms: PlacedOnlyTerms,
): Partial<AdminPlaceOrderPayload> {
  const { commitmentRequirements: requirements } = terms;
  const onPeriodQuote = commitmentOnQuote(requirements);
  const standing = commitmentStandingOf(
    requirements?.currentCommitment ?? null,
    draft.requestedDate(),
  );
  return {
    ...budgetCommitmentPayloadOf(
      terms.payerIsPublic,
      // Sur devis de période, le numéro arrive sur le devis : rien ne part.
      onPeriodQuote ? '' : draft.commitmentNumberFor(proposedCommitmentNumber(standing)),
      draft.commitmentServiceCode(),
    ),
    // Seulement si la société en donne une : le serveur refuserait sinon.
    ...externalOrderNumberPayloadOf(terms.externalOrderNumberAccepted, draft.externalOrderNumber()),
    ...separateInvoicePayloadOf(
      { settlement: draft.settlement(), payerIsInHouse: terms.payerIsInHouse, onPeriodQuote },
      draft.separateInvoice(),
    ),
    ...itemLimitReasonPayloadOf(draft.itemLimitOverriding(), draft.itemLimitReason()),
    // La commande planifiée reprise devient commandée avec celle-ci.
    ...plannedColumnPayloadOf(draft.plannedColumn()),
  };
}
