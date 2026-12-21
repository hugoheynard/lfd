/**
 * **Les codes comptables des clients** (`GET` et
 * `POST admin/accounting/ledger-accounts`) : proposés depuis la raison
 * sociale, validés par la comptabilité, puis figés.
 */

import { z } from "zod";

/** `C`, des lettres et des chiffres, et un rang facultatif pour un homonyme (`CLECHALET-2`). */
export const LEDGER_CODE_PATTERN = /^C[A-Z0-9]+(?:-\d+)?$/;

/**
 * La longueur admise : `C` et 12 caractères, rang d'homonyme compris (décidé
 * par Hugo le 2026-12-17). Le logiciel du cabinet coupe au-delà.
 */
export const LEDGER_CODE_MAX_LENGTH = 13;

/** La raison qui retient une pièce de l'export VE3 quand un client n'a pas de code figé. */
export const LEDGER_EXPORT_MISSING_CODES = "accounting.ledger_export.missing_codes";

/** La raison qui retient la pièce d'un ponctuel tant que le compte « clients divers » n'a pas de code. */
export const LEDGER_EXPORT_SUNDRY_CODE_MISSING =
  "accounting.ledger_export.sundry_customers_code_missing";

/**
 * Les raisons qui arrêtent TOUT l'export d'une société, pas la seule pièce :
 * un code comptable se crée avant d'exporter (décidé par Hugo le 2026-12-21).
 */
export const LEDGER_EXPORT_STOPPING_REASONS: readonly string[] = [
  LEDGER_EXPORT_MISSING_CODES,
  LEDGER_EXPORT_SUNDRY_CODE_MISSING,
];

/** Ce qu'une validation accepte d'un coup : tous les clients facturés, avec de la marge. */
export const LEDGER_ACCOUNTS_MAX = 1000;

/** `POST admin/accounting/ledger-accounts` — les codes à figer. */
export const assignLedgerAccountsPayloadSchema = z.object({
  accounts: z
    .array(z.object({ payerCompanyId: z.string().min(1), code: z.string().min(1) }))
    .min(1, "aucun code à figer")
    .max(LEDGER_ACCOUNTS_MAX),
});
export type AssignLedgerAccountsPayload = z.infer<typeof assignLedgerAccountsPayloadSchema>;

/** Un client facturé qui n'a pas encore de code. */
export interface PendingLedgerAccountView {
  readonly payerCompanyId: string;
  /** La référence du compte client (`C-9P2X4B`) ; `null` si sa fiche est introuvable. */
  readonly reference: string | null;
  /** La raison sociale de sa plus ancienne facture. */
  readonly legalName: string;
  readonly siren: string;
  /** `null` : le nom ne donne aucun code, il se saisit. */
  readonly proposedCode: string | null;
}

/** Un client dont le code est figé. */
export interface AssignedLedgerAccountView {
  readonly payerCompanyId: string;
  readonly reference: string | null;
  /** La raison sociale d'aujourd'hui, ou celle du code si la fiche est introuvable. */
  readonly legalName: string;
  /** `null` : un acheteur ponctuel particulier, qui n'a pas de SIREN. */
  readonly siren: string | null;
  readonly code: string;
}

export interface LedgerAccountsView {
  readonly pending: readonly PendingLedgerAccountView[];
  readonly assigned: readonly AssignedLedgerAccountView[];
}
