/**
 * **Une vente d'origine**, telle que l'export fiscal la lit (`plan-e5.md`,
 * § 6.5) : le billet émis à l'origine — commande, offre ou inscription —,
 * complété de son dernier réémis quand une séance a été reportée. Un report
 * n'est ni une vente nouvelle, ni une vente d'une autre période : il change la
 * séance finale et l'état, rien d'autre.
 *
 * Tout ce qui s'imprime est recopié des colonnes `print_*` du billet
 * d'origine : la ligne dit ce que l'acheteur a reçu, pas ce que le programme
 * dit aujourd'hui.
 */
export interface FiscalSale {
  readonly legalEntityName: string;
  readonly eventTitle: string;
  readonly ticketTypeName: string;
  /** `paid`, `invitation` ou `free`, tel qu'écrit sur le billet. */
  readonly mention: string;
  /** Le prix payé, remise déduite ; `0` pour un offert ou un gratuit. */
  readonly priceCents: number;
  /** `null` sur un billet sans taux (gratuit). */
  readonly vatRatePercent: number | null;
  readonly originTicketCode: string;
  /** La commande qui l'a payé ; `null` hors d'une commande. */
  readonly purchaseId: string | null;
  /** L'état de la commande (`refunded_by_hand`, …) ; `null` hors d'une commande. */
  readonly purchaseState: string | null;
  readonly issuedAt: Date;
  readonly originStartsAt: Date;
  /** La séance du dernier billet de la chaîne : celle d'origine sans report. */
  readonly finalStartsAt: Date;
  readonly finalVenueName: string | null;
  /** `valid`, `used` ou `cancelled`, sur le dernier billet de la chaîne. */
  readonly finalState: string;
  readonly finalCancellationReason: string | null;
  readonly finalCancelledAt: Date | null;
  /** Ce que les décisions de remboursement rendent sur la chaîne ; `0` sans décision. */
  readonly refundDecidedCents: number;
}
