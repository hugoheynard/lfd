/**
 * **Les codes comptables des clients** (`GET` et
 * `POST admin/accounting/ledger-accounts`) : proposés depuis la raison
 * sociale, validés par la comptabilité, puis figés.
 */

import { z } from "zod";

/** `C`, des lettres et des chiffres, et un rang facultatif pour un homonyme (`CLECHALET-2`). */
export const LEDGER_CODE_PATTERN = /^C[A-Z0-9]+(?:-\d+)?$/;

/**
 * La longueur admise, `C` et rang compris. Une borne technique : la limite du
 * logiciel du cabinet n'est pas connue, et se pose ici avant de figer un code.
 */
export const LEDGER_CODE_MAX_LENGTH = 32;

/** Le code du refus de l'export VE3 quand des clients du mois n'ont pas de code figé. */
export const LEDGER_EXPORT_MISSING_CODES = "accounting.ledger_export.missing_codes";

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
