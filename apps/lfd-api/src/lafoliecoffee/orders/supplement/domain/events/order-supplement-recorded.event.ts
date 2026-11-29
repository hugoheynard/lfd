import type { JournaledEvent, JournalFact } from "../../../../../platform/journal/journal-fact.js";
import type { SupplementKind } from "../entities/supplement-link.js";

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
}

/**
 * **« Un complément est constaté après coup »** (`plan-pointage-avant-facture.md`,
 * §§ 35 et 36) — écrit au journal dans l'unité du geste. Le seul fait du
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
      },
    };
  }
}
