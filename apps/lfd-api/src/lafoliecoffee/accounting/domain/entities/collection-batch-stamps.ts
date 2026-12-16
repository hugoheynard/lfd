/** Un instant et la fiche staff (identifiant LOCAL, jamais un `sub`). */
export interface StaffStamp {
  readonly at: Date;
  readonly staffId: string;
}

/**
 * Qui a préparé le lot : une fiche staff, ou l'automatisme (plan
 * `prelevement-automatique.md`, PA3). Deux formes, pas un identifiant
 * nullable : un lot `system` n'a pas de fiche à joindre à l'annuaire, et un
 * lot `staff` ne peut pas en manquer.
 */
export type ConstitutionAuthor =
  { readonly kind: "staff"; readonly staffId: string } | { readonly kind: "system" };

/** Le rejet du fichier entier par la banque : qui l'a déclaré, quand, pourquoi. */
export interface BankRejectionStamp extends StaffStamp {
  readonly reason: string;
  /** Absent : la banque. */
  readonly origin?: BatchRejectionOrigin | undefined;
}

/**
 * Pourquoi un lot déposé ne prélèvera rien : `bank`, la banque a refusé son
 * fichier (le plus souvent laissé absent) ; `never_sent`, l'équipe ne l'a jamais
 * envoyé. Des VALEURS : elles
 * vivent en base (`collection_batch.rejection_origin`).
 */
export type BatchRejectionOrigin = "bank" | "never_sent";

/** L'instant de la constitution et son auteur. */
export interface ConstitutionStamp {
  readonly at: Date;
  readonly by: ConstitutionAuthor;
}
