import type { ManualInvoiceSummaryView } from '@lfd/backoffice-contracts';

import type { DraftDiscountKind, DraftUnit } from './manual-invoice-draft';
import type { PaymentChoice } from './manual-invoice-issue';

/** Les mots de la facture libre, une fois pour ses écrans. */

export const UNIT_OPTIONS: readonly { readonly value: DraftUnit; readonly label: string }[] = [
  { value: 'H87', label: 'Pièce' },
  { value: 'KGM', label: 'Kilo' },
];

export function unitLabel(unitCode: string): string {
  return UNIT_OPTIONS.find((option) => option.value === unitCode)?.label ?? unitCode;
}

export const BUYER_KIND_LABELS: Readonly<Record<ManualInvoiceSummaryView['buyerKind'], string>> = {
  company: 'Client',
  one_off_business: 'Pro ponctuel',
  one_off_person: 'Particulier',
};

export const PAYMENT_CHOICE_LABELS: Readonly<Record<PaymentChoice | 'link', string>> = {
  transfer: 'Virement',
  link: 'Lien de paiement',
  on_account: 'Au compte',
  offered: 'Offerte',
};

/** Le genre d'une remise de ligne : le montant y est un rabais par unité. */
export const LINE_DISCOUNT_OPTIONS: readonly {
  readonly value: DraftDiscountKind;
  readonly label: string;
}[] = [
  { value: 'none', label: 'Sans remise' },
  { value: 'percent', label: 'En %' },
  { value: 'amount', label: 'Rabais par unité (€)' },
];

/** Le genre d'une remise de groupe ou de facture : le montant y est un total. */
export const DOCUMENT_DISCOUNT_OPTIONS: readonly {
  readonly value: DraftDiscountKind;
  readonly label: string;
}[] = [
  { value: 'none', label: 'Sans remise' },
  { value: 'percent', label: 'En %' },
  { value: 'amount', label: 'Montant (€)' },
];

/**
 * Le jour de Paris d'un instant, `AAAA-MM-JJ` : la date de livraison par
 * défaut, et le plus tôt qu'une version de compte peut prendre effet — le
 * serveur juge, à l'heure de Paris lui aussi.
 */
export function parisDay(instant: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);
}

/** `2026-12-12T09:05:00Z` → « 12 décembre 2026 à 10:05 », à l'heure de Paris. */
export function parisDateTime(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris',
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(new Date(iso));
}

/** Les taux d'une activité qui ont un compte, du plus petit au plus grand. */
export function ratesOf(activity: {
  readonly accounts: readonly { readonly ratePercent: number }[];
}): number[] {
  return [...new Set(activity.accounts.map((account) => account.ratePercent))].sort(
    (a, b) => a - b,
  );
}
