import type { PrintableIdentityView } from "../../channels/readings/printable-identity.js";
import { LegalAddress } from "../domain/value-objects/legal-address.js";

/**
 * Les colonnes de l'identité, et elles seules : une lecture d'identité ne
 * ramène ni l'IBAN scellé ni la proposition en attente.
 */
export const PRINTABLE_IDENTITY_SELECT = {
  id: true,
  name: true,
  legalForm: true,
  siren: true,
  vatNumber: true,
  rcs: true,
  shareCapitalCents: true,
  addressLine1: true,
  addressLine2: true,
  postalCode: true,
  city: true,
  countryCode: true,
  archivedAt: true,
} as const;

/** Ce que rend la sélection ci-dessus. */
export interface PrintableIdentityRow {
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
  readonly archivedAt: Date | null;
}

/** Ligne → identité imprimable. Le siège passe par son value object, qui le met en lignes. */
export function toPrintableIdentity(row: PrintableIdentityRow): PrintableIdentityView {
  return {
    id: row.id,
    name: row.name,
    legalForm: row.legalForm,
    siren: row.siren,
    vatNumber: row.vatNumber,
    rcs: row.rcs,
    shareCapitalCents: row.shareCapitalCents,
    addressLines: LegalAddress.create({
      line1: row.addressLine1,
      line2: row.addressLine2,
      postalCode: row.postalCode,
      city: row.city,
      countryCode: row.countryCode,
    }).lines(),
    archived: row.archivedAt !== null,
  };
}
