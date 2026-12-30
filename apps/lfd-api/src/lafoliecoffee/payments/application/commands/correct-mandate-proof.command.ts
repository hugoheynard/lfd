/** Le bon papier d'un mandat activé sur le mauvais : son scan, sa date, le motif. */
export interface MandateProofCorrection {
  readonly fileName: string;
  readonly bytes: Buffer;
  /** Le jour porté par le PAPIER, `AAAA-MM-JJ`. */
  readonly signedAt: string;
  readonly reason: string;
  /** La révision de la pièce que la personne a vue avant de la remplacer. */
  readonly proofRevision: string;
}

/** Remplace le scan d'un mandat **actif**, sans toucher à sa référence. */
export class CorrectMandateProofCommand {
  constructor(
    readonly companyId: string,
    readonly mandateId: string,
    readonly correction: MandateProofCorrection,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}
