/**
 * La facture regroupée d'un payeur pour UNE clôture
 * (`plan-facture-carte-regroupee.md`, § 8.3) — la clé de
 * `card_grouped_invoice_outcome`.
 */
export interface CardGroupedOutcomeKey {
  readonly legalEntityId: string;
  readonly payerCompanyId: string;
  readonly periodClosesAt: Date;
}

/** Ce que la clôture a donné pour ce payeur. */
export type CardGroupedOutcome = "issued" | "empty" | "blocked";

/**
 * Port de LECTURE de l'issue : le verdict d'une commande regroupée la lit
 * (§ 8.1 — une issue, quelle qu'elle soit, libère les commandes qui n'y sont
 * pas vers leur facture seule), et l'émission y lit son rejeu.
 */
export abstract class CardGroupedOutcomeReader {
  /** `null` : la facture regroupée de cette clôture n'a jamais été tentée. */
  abstract outcomeOf(key: CardGroupedOutcomeKey): Promise<CardGroupedOutcome | null>;
}

/**
 * Port d'ÉCRITURE de l'issue, dans la transaction de l'émission. La base
 * tient qu'une issue `issued` ne se défait pas
 * (`card_grouped_invoice_outcome_final`).
 */
export abstract class CardGroupedInvoiceOutcomes {
  abstract recordIssued(key: CardGroupedOutcomeKey, invoiceId: string, at: Date): Promise<void>;

  /** Aucune commande à facturer : l'issue s'écrit quand même (§ 8.3). */
  abstract recordEmpty(key: CardGroupedOutcomeKey, at: Date): Promise<void>;

  /**
   * Le refus en clair ; rend `false` quand le même refus était déjà rangé —
   * le journal ne le redit pas.
   */
  abstract recordBlocked(key: CardGroupedOutcomeKey, message: string, at: Date): Promise<boolean>;
}
