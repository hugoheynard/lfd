import type { JournaledEvent, JournalFact } from "../../../../../platform/journal/journal-fact.js";

/**
 * Des commandes internes d'un restaurant pointées en un geste, pour un mois
 * civil de Paris. Un seul fait par geste ; aucune clôture de facturation en
 * jeu (plan `plan-commandes-a-zero-et-offertes.md`, § 2.7).
 */
export class InHouseOrdersPointedEvent implements JournaledEvent {
  constructor(
    readonly restaurant: { readonly id: string; readonly name: string },
    readonly month: string,
    readonly orderReferences: readonly string[],
    readonly note: string,
  ) {}

  journalFact(): JournalFact {
    return {
      type: "in_house_orders.pointed",
      subjectType: "company",
      subjectId: this.restaurant.id,
      payload: {
        subjectLabel: this.restaurant.name,
        month: this.month,
        orders: [...this.orderReferences],
        note: this.note,
      },
    };
  }
}
