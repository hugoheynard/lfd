/** La proposition de compte en attente, telle que la fiche la montre. */
export interface PendingCreditorAccountRecord {
  readonly id: string;
  /** Quatre caractères de l'IBAN, jamais plus. */
  readonly last4: string;
  readonly bic: string;
  readonly holder: string;
  readonly line1: string;
  readonly line2: string;
  readonly postalCode: string;
  readonly city: string;
  readonly countryCode: string;
  /** La fiche staff de l'auteur ; son nom se résout dans l'annuaire. */
  readonly proposedByStaffId: string;
  readonly proposedAt: string;
}

/**
 * **La fiche de la société pour l'écran** : identité, siège, compte créancier
 * (quatre caractères de l'IBAN, le bloc du RIB en entier), la proposition en
 * attente, le gel du titulaire, ce qui manque pour encaisser, le logo et la
 * place de l'entité dans l'ensemble (`isLastActive`).
 *
 * Ce que la société ne sait pas — sa facturation, son prélèvement, ses
 * factures — l'application l'ajoute.
 */
export interface EntityRecord {
  readonly id: string;
  readonly name: string;
  readonly legalForm: string;
  readonly siren: string;
  readonly vatNumber: string;
  readonly rcs: string;
  readonly shareCapitalCents: number;
  readonly addressLine1: string;
  readonly addressLine2: string;
  readonly postalCode: string;
  readonly city: string;
  readonly countryCode: string;
  /** `""` sans ICS : l'absence est un état normal, que `missingToCollect` nomme. */
  readonly ics: string;
  readonly creditorAccountLast4: string;
  readonly creditorBic: string;
  readonly creditorAccountHolder: string;
  readonly creditorAccountLine1: string;
  readonly creditorAccountLine2: string;
  readonly creditorAccountPostalCode: string;
  readonly creditorAccountCity: string;
  readonly creditorAccountCountryCode: string;
  readonly creditorIdentityFrozen: boolean;
  readonly pendingCreditorAccount: PendingCreditorAccountRecord | null;
  readonly archivedAt: string | null;
  readonly canCollect: boolean;
  readonly missingToCollect: readonly string[];
  /** Un booléen, jamais la clé de stockage. */
  readonly hasLogo: boolean;
  /** La seule entité en service : l'archiver est refusé. */
  readonly isLastActive: boolean;
}

/** Lit les fiches des entités, archivées comprises. */
export abstract class EntityRecords {
  /** Toutes les fiches, celles en service d'abord, puis par nom. */
  abstract list(): Promise<readonly EntityRecord[]>;

  /** Une fiche, ou `null` si l'identifiant n'en désigne aucune. */
  abstract of(legalEntityId: string): Promise<EntityRecord | null>;
}
