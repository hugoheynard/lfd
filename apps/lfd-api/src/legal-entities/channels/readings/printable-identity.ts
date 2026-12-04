/**
 * **L'identité imprimable de la société** — ce qu'une facture, un mandat ou
 * un avis recopient de l'émetteur : raison sociale, forme, SIREN, TVA, RCS,
 * capital, siège, et si elle est encore en service.
 *
 * Une copie, jamais l'agrégat : un lecteur d'un autre bloc n'a rien à muter.
 */
export interface PrintableIdentityView {
  readonly id: string;
  readonly name: string;
  readonly legalForm: string;
  readonly siren: string;
  readonly vatNumber: string;
  readonly rcs: string;
  readonly shareCapitalCents: number;
  /** Le siège, en lignes prêtes à imprimer. */
  readonly addressLines: readonly string[];
  readonly archived: boolean;
}

/** Lit l'identité d'une entité, archivées comprises. */
export abstract class PrintableIdentity {
  /** L'identité de l'entité, ou `null` si l'identifiant n'en désigne aucune. */
  abstract of(legalEntityId: string): Promise<PrintableIdentityView | null>;
}
