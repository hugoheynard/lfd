import type { CreditorColumns } from "../../../creditor/domain/entities/creditor-columns.js";
import type { LegalAddress } from "../value-objects/legal-address.js";
import type { Siren } from "../value-objects/siren.js";

/** L'identité déclarée à la création. Les coordonnées bancaires viennent après. */
export interface LegalEntityDeclaration {
  readonly id: string;
  readonly name: string;
  readonly legalForm: string;
  readonly siren: Siren;
  readonly address: LegalAddress;
  readonly rcs: string;
  readonly shareCapitalCents: number;
  readonly vatNumber: string;
}

/** Ce qu'une correction de la fiche peut changer — le SIREN, jamais. */
export interface IdentityCorrection {
  readonly name: string;
  readonly legalForm: string;
  readonly rcs: string;
  readonly shareCapitalCents: number;
  readonly vatNumber: string;
}

/** Les colonnes de la société elle-même : identité, siège, logo, en service. */
export interface SocietyColumns {
  readonly id: string;
  readonly name: string;
  readonly legalForm: string;
  readonly siren: string;
  readonly addressLine1: string;
  readonly addressLine2: string;
  readonly postalCode: string;
  readonly city: string;
  readonly countryCode: string;
  readonly rcs: string;
  readonly shareCapitalCents: number;
  readonly vatNumber: string;
  /**
   * La clé de l'objet de stockage qui porte le logo, ou `null`. 🔴 Elle ne sort
   * d'aucune API — une clé qui sort finit par être acceptée en entrée.
   */
  readonly logoKey: string | null;
  readonly archivedAt: Date | null;
}

/**
 * L'état complet de la ligne, tel qu'il vit en base : la société, son
 * créancier, et la version lue — le verrou optimiste, que `save` compare
 * sans que l'agrégat la juge jamais. Aucun type Prisma ici.
 */
export type LegalEntitySnapshot = SocietyColumns &
  CreditorColumns & {
    readonly version: number;
  };
