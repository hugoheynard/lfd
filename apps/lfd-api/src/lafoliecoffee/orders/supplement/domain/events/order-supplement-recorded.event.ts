import type { SubstitutionReadPricing } from "@lfd/contracts";

import type { JournaledEvent, JournalFact } from "../../../../../platform/journal/journal-fact.js";
import type { SupplementKind, SupplementSubstitution } from "../entities/supplement-link.js";

/** Ce que le fait dit d'un complément validé. */
export interface SupplementRecordedFact {
  readonly supplementOrderId: string;
  readonly supplementOrderNumber: string;
  readonly originOrderId: string;
  readonly originOrderNumber: string;
  readonly proposalId: string;
  readonly kind: SupplementKind;
  readonly receivedOn: string;
  readonly pricedAsOf: Date;
  readonly lines: readonly { readonly sku: string; readonly quantity: number }[];
  readonly totalHtCents: number;
  readonly totalCents: number;
  readonly reasonCode: string;
  readonly reason: string;
  /** Un remplacement : ce qu'il remplace, la correction du bon d'origine, la remise de plafond (HT), le prix choisi. */
  readonly substitution?:
    | (SupplementSubstitution & {
        readonly ceilingCents: number;
        readonly pricing: SubstitutionReadPricing;
      })
    | undefined;
}

/**
 * **« Un complément est constaté après coup »** (`le-pointage-et-les-rattrapages.md`) — écrit au journal dans l'unité du geste. Le seul fait du
 * complément : ni `commerce.order_placed`, ni `order.fulfilled` ne partent —
 * aucun e-mail, aucun rattachement au transfert, aucun point. Son montant est
 * ce que le journal de la croissance compte.
 */
export class OrderSupplementRecordedEvent implements JournaledEvent {
  constructor(readonly fact: SupplementRecordedFact) {}

  journalFact(): JournalFact {
    const { fact } = this;
    return {
      type: "order.supplement_recorded",
      subjectType: "order",
      subjectId: fact.supplementOrderId,
      payload: {
        subjectLabel: fact.supplementOrderNumber,
        origin: { id: fact.originOrderId, name: fact.originOrderNumber },
        proposalId: fact.proposalId,
        kind: fact.kind,
        receivedOn: fact.receivedOn,
        pricedAsOf: fact.pricedAsOf.toISOString(),
        lines: fact.lines.map(({ sku, quantity }) => ({ sku, quantity })),
        totalHtCents: fact.totalHtCents,
        totalCents: fact.totalCents,
        reasonCode: fact.reasonCode,
        reason: fact.reason,
        ...substitutionPayloadOf(fact.substitution),
      },
    };
  }
}

/** Les champs d'un remplacement ; rien pour un complément. */
function substitutionPayloadOf(
  substitution: SupplementRecordedFact["substitution"],
): Record<string, unknown> {
  if (substitution === undefined) {
    return {};
  }
  return {
    replaced: {
      sku: substitution.replacedSku,
      quantity: substitution.replacedQuantity,
      saleUnit: substitution.replacedSaleUnit,
    },
    correctionId: substitution.correctionId,
    ceilingCents: substitution.ceilingCents,
    pricing: substitution.pricing,
  };
}
