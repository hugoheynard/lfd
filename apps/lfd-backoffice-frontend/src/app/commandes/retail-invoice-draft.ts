import type {
  EstablishRetailInvoicePayload,
  RetailInvoicePrefillView,
} from '@lfd/backoffice-contracts';

import { DEFAULT_COUNTRY } from '../shared/country-options';

/** À qui la facture d'un particulier est adressée, telle qu'on la tape. */
export interface RetailInvoiceDraft {
  readonly name: string;
  /** Une ligne d'adresse par ligne de texte, code postal et ville compris. */
  readonly address: string;
  /** ISO 3166-1 alpha-2 ; `null` : effacé. */
  readonly countryCode: string | null;
  readonly email: string;
}

/** Ce qui manque ou ne va pas, champ par champ ; absent : le champ est bon. */
export type RetailInvoiceIssues = Partial<Record<keyof RetailInvoiceDraft, string>>;

/** La borne du contrat (`establishRetailInvoicePayloadSchema`, vérifié le 2026-12-22). */
const ADDRESS_LINES_MAX = 6;
/** La même forme que celle que l'API exige (`one-off-buyer.ts`, vérifié le 2026-12-22). */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

export function draftOf(prefill: RetailInvoicePrefillView): RetailInvoiceDraft {
  return {
    name: prefill.name,
    address: prefill.addressLines.join('\n'),
    countryCode: prefill.countryCode ?? DEFAULT_COUNTRY,
    email: prefill.email ?? '',
  };
}

export function retailInvoiceIssues(draft: RetailInvoiceDraft): RetailInvoiceIssues {
  const lines = addressLinesOf(draft.address);
  const email = draft.email.trim();
  return {
    ...(draft.name.trim() === ''
      ? { name: 'Le nom manque : écrire le prénom et le nom du client.' }
      : {}),
    ...(lines.length === 0
      ? { address: 'L’adresse manque : elle s’imprime sur la facture.' }
      : lines.length > ADDRESS_LINES_MAX
        ? { address: `L’adresse tient en ${ADDRESS_LINES_MAX} lignes au plus.` }
        : {}),
    ...(draft.countryCode === null ? { countryCode: 'Choisir le pays dans la liste.' } : {}),
    ...(email !== '' && !EMAIL_PATTERN.test(email)
      ? { email: 'Cette adresse e-mail n’est pas complète : la corriger, ou laisser vide.' }
      : {}),
  };
}

/** La saisie à envoyer ; `null` tant qu'il manque quelque chose. */
export function retailInvoicePayload(
  draft: RetailInvoiceDraft,
): EstablishRetailInvoicePayload | null {
  if (draft.countryCode === null || Object.keys(retailInvoiceIssues(draft)).length > 0) {
    return null;
  }
  const email = draft.email.trim();
  return {
    name: draft.name.trim(),
    addressLines: addressLinesOf(draft.address),
    countryCode: draft.countryCode,
    ...(email === '' ? {} : { email }),
  };
}

function addressLinesOf(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}
