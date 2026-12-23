/** Facture (UNTDID 1001 : 380) ou avoir (381). */
export type JournalPieceKind = "invoice" | "credit_note";

/** Une personne au compte des particuliers, une société au sien ou au compte commun. */
export type JournalBuyerKind = "person" | "business";

/**
 * Comment la facture se règle, figé à son émission : acquittée par carte, à
 * payer par lien, à prélever, à régler par virement, ou rien à payer.
 */
export type JournalMeans = "card_paid" | "card_due" | "direct_debit" | "bank_transfer" | "none";

/** La part d'un taux sur la pièce, recopiée de sa ventilation figée. */
export interface JournalVatShare {
  /** En pourcentage tel qu'écrit sur la pièce : `20`, `10`, `5.5`. */
  readonly ratePercent: number;
  readonly taxableBaseCents: number;
  readonly vatCents: number;
}

/**
 * **Une pièce de billets telle que le journal la lit** — le modèle propre au
 * journal, que la lecture d'`invoicing` remplit. Un avoir est en POSITIF :
 * l'écriture inverse le sens, pas le signe.
 */
export interface JournalPiece {
  readonly invoiceId: string;
  /** La commande, payeur opaque de la pièce : l'avoir suit le compte de sa facture. */
  readonly purchaseId: string;
  readonly kind: JournalPieceKind;
  readonly number: string;
  /** Jour d'émission, `AAAA-MM-JJ`. */
  readonly issuedOn: string;
  readonly buyerName: string;
  readonly buyerKind: JournalBuyerKind;
  /** `null` pour une personne. */
  readonly buyerSiren: string | null;
  /** Un avoir porte le moyen de la facture qu'il corrige. */
  readonly means: JournalMeans;
  readonly totalHtCents: number;
  readonly totalVatCents: number;
  readonly totalTtcCents: number;
  readonly vatShares: readonly JournalVatShare[];
}

/** Une ligne d'écriture : exactement un des deux montants est posé. */
export interface JournalLine {
  readonly journal: string;
  readonly issuedOn: string;
  readonly documentNumber: string;
  readonly account: string;
  readonly label: string;
  readonly debitCents: number | null;
  readonly creditCents: number | null;
  /** Par où l'argent est venu (`journalChannel`) ; vide si on ne le sait pas. */
  readonly channel: string;
}

/** En positif pour une facture, en négatif pour un avoir. */
export function signedTtcCents(piece: JournalPiece): number {
  return piece.kind === "credit_note" ? -piece.totalTtcCents : piece.totalTtcCents;
}
