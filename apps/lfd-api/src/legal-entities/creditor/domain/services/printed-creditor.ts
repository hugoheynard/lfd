import type { LegalEntity } from "../../../entity/domain/entities/legal-entity.js";

/**
 * **Le créancier tel qu'il s'imprime** — ICS, compte CONFIRMÉ (jamais la
 * proposition en attente), titulaire et adresse du RIB, et ce qui manque
 * encore pour encaisser.
 *
 * L'IBAN y est en entier : c'est ce qu'un lot SEPA, un mandat ou une facture
 * au virement recopient. Seule la lecture `CreditorAccountOf` du canal le
 * rend ; la fiche d'écran n'en garde que quatre caractères.
 */
export interface PrintedCreditor {
  readonly ics: string | null;
  readonly creditorIban: string | null;
  readonly creditorBic: string | null;
  readonly accountHolder: string | null;
  readonly accountAddressLines: readonly string[] | null;
  /** Vide quand l'entité peut encaisser ; sinon, chaque manque nommé. */
  readonly missingToCollect: readonly string[];
}

/** Le créancier imprimable d'une entité, tiré de l'agrégat : une seule définition. */
export function printedCreditorOf(entity: LegalEntity): PrintedCreditor {
  const account = entity.creditorAccount;
  return {
    ics: entity.ics?.value ?? null,
    creditorIban: account?.iban.value ?? null,
    creditorBic: account?.bic.value ?? null,
    accountHolder: account?.holder ?? null,
    accountAddressLines: account?.address.lines() ?? null,
    missingToCollect: entity.missingToCollect(),
  };
}
