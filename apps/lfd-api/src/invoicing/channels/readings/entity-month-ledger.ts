/** La part d'un taux sur une pièce, relue de sa ventilation figée. */
export interface LedgerVatShare {
  /** En pourcentage tel qu'écrit sur la pièce : `20`, `10`, `5.5`. */
  readonly rate: number;
  /** Marchandises − remises + frais (livraison comprise), en centimes. */
  readonly taxableBaseCents: number;
  readonly vatCents: number;
}

/** Une pièce émise du mois, ce qu'il faut pour l'écrire au journal des ventes. */
export interface LedgerPiece {
  readonly id: string;
  readonly number: string;
  /** `380` facture, `381` avoir. */
  readonly type: "380" | "381";
  /** Jour d'émission, `AAAA-MM-JJ` (la colonne `DATE`, déjà un jour de Paris). */
  readonly issuedOn: string;
  /** Le payeur, dont l'application tire le compte client. */
  readonly payerCompanyId: string;
  /** La raison sociale de l'acheteur figée sur la pièce. */
  readonly buyerName: string;
  readonly totalHtCents: number;
  readonly totalVatCents: number;
  readonly totalTtcCents: number;
  readonly vatShares: readonly LedgerVatShare[];
}

/**
 * **Les pièces émises d'une société par une application pour un mois civil**
 * — factures et avoirs, dans l'ordre des rangs, avec leur ventilation par taux relue par
 * le bloc qui l'écrit : l'export comptable ne relit pas le JSON de la pièce
 * avec une seconde définition. Une application ne reçoit que ses pièces :
 * ses comptes de ventes ne valent que pour elles, et une seconde application
 * émettant sous la même société a sa propre liste.
 */
export abstract class EntityMonthLedger {
  /**
   * `issuingApplication` : la valeur opaque que l'application pose sur ses
   * demandes (`lafoliecoffee`). `month` de 1 à 12. Un mois sans pièce rend une liste vide ; une société
   * inconnue aussi — son existence se juge au canal `legal-entities`.
   *
   * @throws {UnreadableInvoiceError} une pièce dont la ventilation ou
   *   l'acheteur sort du schéma : tout le mois est refusé, jamais rendu à moitié.
   */
  abstract of(
    legalEntityId: string,
    issuingApplication: string,
    year: number,
    month: number,
  ): Promise<readonly LedgerPiece[]>;
}
