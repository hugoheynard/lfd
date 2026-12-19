/** Un code promo tel que l'équipe le relit (`plan-e4.md`, § 5.6). */
export interface FolieEventPromoCodeView {
  readonly id: string;
  readonly code: string;
  readonly percentOff: number | null;
  readonly amountOffCents: number | null;
  readonly ticketTypeIds: readonly string[];
  /** `null` : sans maximum. */
  readonly maxUses: number | null;
  /** Utilisations en cours ou payées. */
  readonly used: number;
  /** Utilisations reprises AU-DELÀ du maximum par un paiement arrivé après la fin du délai. */
  readonly overused: number;
  readonly validFrom: string | null;
  readonly validUntil: string | null;
  readonly createdAt: string;
  readonly archivedAt: string | null;
}

/** L'identifiant du code créé : l'écran relit la liste ensuite. */
export interface FolieEventPromoCodeCreatedView {
  readonly id: string;
}
