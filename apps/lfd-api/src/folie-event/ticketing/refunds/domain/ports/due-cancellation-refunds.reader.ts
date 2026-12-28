/** Une commande qu'une annulation de soirée doit encore rembourser. */
export interface DueCancellationRefund {
  readonly eventCancellationId: string;
  readonly purchaseId: string;
  readonly eventId: string;
  readonly legalEntityId: string;
  /** Qui a validé l'annulation. */
  readonly decidedBy: string;
  /** La dernière commande que l'annulation a remboursée, ou la décision elle-même. */
  readonly progressedAt: Date;
}

/**
 * **Ce qui reste à rembourser** après les annulations de soirées (`plan-e5.md`,
 * § 6.4) : les commandes payées d'une soirée annulée qui ont encore un billet à
 * rendre et pas de décision pour cette annulation, dans l'ordre de leur
 * identifiant. Une commande traitée en sort d'elle-même : sa décision existe,
 * ou ses billets sont rendus.
 */
export abstract class DueCancellationRefundsReader {
  abstract next(limit: number): Promise<readonly DueCancellationRefund[]>;
}
