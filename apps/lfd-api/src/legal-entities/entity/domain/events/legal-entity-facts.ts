import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les **faits de la société** — ce que le journal retient de notre identité
 * d'émetteur et de son compte créancier, sous le sujet `legal_entity`.
 *
 * Ce sont des valeurs écrites : elles gardent leur nom. Chacun de ces champs
 * finit imprimé sur un document opposable, ou décide d'où l'argent arrive ;
 * le jour où un mandat est contesté, la question est « quelle adresse portait
 * le papier qu'il a signé, et qui l'avait saisie ».
 *
 * ⚠️ Aucun de ces payloads ne porte l'IBAN : quatre caractères au plus.
 */
export const LEGAL_ENTITY_FACTS = {
  /** Une entité émettrice est déclarée — sans ICS ni compte, c'est normal. */
  declared: "legal_entity.declared",
  /** Raison sociale, forme, RCS, capital, TVA ou adresse corrigés. */
  corrected: "legal_entity.corrected",
  /** L'ICS est attribué. **Une seule fois dans la vie de l'entité.** */
  creditorIdentifierAssigned: "legal_entity.creditor_identifier_assigned",
  /** Le compte où l'argent arrive change (première saisie, ou confirmation). */
  creditorAccountChanged: "legal_entity.creditor_account_changed",
  /** Une modification du compte attend la confirmation d'un second membre. */
  creditorAccountProposed: "legal_entity.creditor_account_proposed",
  /** Une modification en attente est annulée — le compte ne change pas. */
  creditorAccountProposalCancelled: "legal_entity.creditor_account_proposal_cancelled",
  /** L'entité n'émet plus rien ; ses documents passés restent. */
  archived: "legal_entity.archived",
  restored: "legal_entity.restored",
} as const satisfies Readonly<Record<string, JournalFactType>>;

/** Le sujet de tous ces faits, écrit une fois. */
export const LEGAL_ENTITY_SUBJECT = "legal_entity";

/**
 * L'entité dont parle un fait : son id, et son nom **au moment du fait** —
 * une raison sociale corrigée depuis se lit sous l'ancienne sur les lignes
 * d'avant.
 */
export interface LegalEntitySubject {
  readonly id: string;
  readonly name: string;
}
