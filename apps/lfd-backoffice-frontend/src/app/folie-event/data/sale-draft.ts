import type { FolieEventEventView, FolieEventTicketTypeInput } from '@lfd/backoffice-contracts';

import { centsOf, eurosOf } from './amounts';
import { rateLabel, ratePercentOf } from './ledger-draft';
import { textDraftOf, textInputOf } from './text-draft';

interface FieldError {
  readonly kind: string;
  readonly message: string;
}

/** Un taux facultatif : vide, `null` ; illisible, `undefined`. */
export function optionalRateOf(raw: string): number | null | undefined {
  return raw.trim() === '' ? null : (ratePercentOf(raw) ?? undefined);
}

/** Un montant facultatif : vide, `null` ; illisible, `undefined`. */
export function optionalCentsOf(raw: string): number | null | undefined {
  return raw.trim() === '' ? null : (centsOf(raw) ?? undefined);
}

export function optionalRateText(ratePercent: number | null): string {
  return ratePercent === null ? '' : rateLabel(ratePercent);
}

export function optionalEurosText(cents: number | null): string {
  return cents === null ? '' : eurosOf(cents);
}

export function rateErrors(raw: string): readonly FieldError[] {
  return optionalRateOf(raw) === undefined
    ? [{ kind: 'rate', message: 'Un taux en pourcentage, deux décimales au plus : 5,5.' }]
    : [];
}

/** Vide ne se signale pas : le champ dit lui-même s'il est attendu. */
export function amountErrors(raw: string): readonly FieldError[] {
  return optionalCentsOf(raw) === undefined
    ? [{ kind: 'amount', message: 'Un prix en euros, au centime près : 12,50.' }]
    : [];
}

/**
 * Les tarifs de l'événement, prêts à repartir tels quels. Les champs sont
 * choisis un à un : l'API refuse les champs qu'elle calcule (le taux qui
 * s'applique) et l'échelle, qui a son propre envoi.
 */
export function ticketTypeInputsOf({
  ticketTypes,
}: FolieEventEventView): readonly FolieEventTicketTypeInput[] {
  return ticketTypes.map((type) => ({
    id: type.id,
    name: textInputOf(textDraftOf(type.name)),
    priceCents: type.priceCents,
    quota: type.quota,
    maxPerOrder: type.maxPerOrder,
    salesOpenAt: type.salesOpenAt,
    salesCloseAt: type.salesCloseAt,
    vatRatePercent: type.vatRatePercent,
    floorCents: type.floorCents,
    ceilingCents: type.ceilingCents,
    hidden: type.hidden,
  }));
}
