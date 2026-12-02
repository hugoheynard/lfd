/**
 * **Le compte créancier d'une entité, tel qu'il s'imprime** — l'ICS, le compte
 * CONFIRMÉ (jamais une proposition en attente), titulaire et adresse du RIB,
 * et ce qui manque encore pour encaisser (l'archivage compris).
 *
 * 🔴 **La seule lecture du bloc qui rend l'IBAN en entier**, parce qu'un lot
 * SEPA, un mandat et une facture au virement doivent le recopier. Qui ne
 * l'imprime pas n'a pas à dépendre de ce port.
 */
export interface CreditorAccountView {
  readonly legalEntityId: string;
  readonly ics: string | null;
  readonly creditorIban: string | null;
  readonly creditorBic: string | null;
  readonly accountHolder: string | null;
  readonly accountAddressLines: readonly string[] | null;
  /** Vide quand l'entité peut encaisser ; sinon, chaque manque nommé. */
  readonly missingToCollect: readonly string[];
}

/** Lit le compte créancier d'une entité. */
export abstract class CreditorAccountOf {
  /** Le compte de l'entité, ou `null` si l'identifiant n'en désigne aucune. */
  abstract of(legalEntityId: string): Promise<CreditorAccountView | null>;
}
