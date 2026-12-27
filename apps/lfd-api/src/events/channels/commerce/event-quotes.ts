import type { EventQuoteView } from "@lfd/backoffice-contracts";

/** Un devis libre, son état lu à cet instant, et son client. */
export interface EventQuote extends EventQuoteView {
  /** `null` pour un acheteur ponctuel, hors annuaire. */
  readonly companyId: string | null;
}

/**
 * **Les devis que les événements rattachent** — déclaré ici, implémenté par la
 * comptabilité du commerce. Sans montant : il se lit sur le devis, sous son droit.
 */
export abstract class EventQuotes {
  /** `null` : aucun devis de cet identifiant. */
  abstract find(quoteId: string): Promise<EventQuote | null>;
}
