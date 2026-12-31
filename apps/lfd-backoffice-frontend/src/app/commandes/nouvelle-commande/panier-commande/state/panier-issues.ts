import { closedProductsText, itemLimitBlockerOf } from '../../item-limits';
import { panierBlockersOf, type PanierBlocker } from '../../panier-blockers';
import type { PanierEntry } from './panier-entry';
import type { PanierEstimate } from './panier-estimate';
import type { PanierInputs } from './panier-inputs';
import type { PanierSettlementRules } from './panier-settlement-rules';

/**
 * Ce qui empêche de valider, dit en clair. Une liste et non un booléen : un bouton grisé
 * sans raison oblige à deviner ce qui manque.
 */
export function panierIssuesOf(
  inputs: Pick<
    PanierInputs,
    | 'cart'
    | 'draft'
    | 'shelfIssue'
    | 'linkOffered'
    | 'settlesOnAccount'
    | 'payerIsPublic'
    | 'payerIsInHouse'
  >,
  entry: PanierEntry,
  rules: PanierSettlementRules,
  estimate: PanierEstimate,
): readonly PanierBlocker[] {
  const draft = inputs.draft();
  const limit = itemLimitBlockerOf(
    estimate.cutoff(),
    draft.itemLimitOverriding(),
    draft.itemLimitReason(),
  );
  const reference = rules.referenceIssue();
  return [
    ...panierBlockersOf({
      empty: inputs.cart().isEmpty(),
      hasBuyer: entry.buyer() !== null,
      requestedDate: draft.requestedDate(),
      fulfillmentIssue: entry.fulfillment().issue,
      shelfIssue: entry.kind() === 'scheduled' ? null : inputs.shelfIssue(),
      settlement: rules.settlement(),
      linkOffered: inputs.linkOffered(),
      settlesOnAccount: inputs.settlesOnAccount(),
      canOffer: rules.canOffer(),
      offerNature: draft.offerNature(),
      offerNote: draft.offerNote(),
      payerIsPublic: inputs.payerIsPublic(),
      payerIsInHouse: inputs.payerIsInHouse(),
      commitmentGaps: rules.commitmentGaps(),
      refusal: estimate.refusal(),
      closedProducts: closedProductsText(estimate.cutoff(), inputs.cart().pricedLines()),
    }),
    ...(limit === null ? [] : [{ text: limit, view: 'lines' as const }]),
    ...(reference === null ? [] : [{ text: reference, view: 'settings' as const }]),
  ];
}
