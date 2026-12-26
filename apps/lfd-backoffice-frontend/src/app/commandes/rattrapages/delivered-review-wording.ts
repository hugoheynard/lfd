import { saleQuantityLabel } from '@lfd/b2b-ui/catalog';
import { formatMillicents } from '@lfd/b2b-ui/order';
import {
  DELIVERED_REVIEW_REASON_CODES,
  DELIVERED_REVIEW_REASON_GROUP_LABELS,
  DELIVERED_REVIEW_REASON_GROUP_OF,
  DELIVERED_REVIEW_REASON_GROUPS,
  DELIVERED_REVIEW_REASON_LABELS,
  type DeliveredReviewChangeView,
  type DeliveredReviewLedgerEntryView,
  type DeliveredReviewReasonCode,
  type OrderSaleUnit,
} from '@lfd/contracts';
import type { FoldSelectOptionGroup } from 'fold-ng';

import { signedEuros } from '../../comptabilite/invoice-dossier-format';
import { shareLabelOf, type ReplacementShare } from './replacement-shares';

/**
 * **Les mots de « Revoir le bon remis »**, mot pour mot
 * (`documentation/commandes/back-office/revoir-le-bon-remis/TEXTES.md`) :
 * pluriels, lignes du détail chiffré et de la synthèse. Aucun montant n'est
 * calculé ici : chacun arrive de l'aperçu serveur (`figures`), ce fichier
 * ne fait que l'écrire.
 */

/** Les motifs, rangés par groupe (`<optgroup>` de la maquette). */
export const DELIVERED_REVIEW_REASON_GROUPED_OPTIONS: readonly FoldSelectOptionGroup<DeliveredReviewReasonCode>[] =
  DELIVERED_REVIEW_REASON_GROUPS.map((group) => ({
    label: DELIVERED_REVIEW_REASON_GROUP_LABELS[group],
    options: DELIVERED_REVIEW_REASON_CODES.filter(
      (code) => DELIVERED_REVIEW_REASON_GROUP_OF[code] === group,
    ).map((code) => ({ value: code, label: DELIVERED_REVIEW_REASON_LABELS[code] })),
  }));

function lower(name: string): string {
  return name.charAt(0).toLowerCase() + name.slice(1);
}

/** « Pain au chocolat » → « pains au chocolat » : le premier mot prend le s. */
export function pluralName(name: string): string {
  const [first = '', ...rest] = lower(name).split(' ');
  const plural = /[sxz]$/u.test(first) ? first : `${first}s`;
  return [plural, ...rest].join(' ');
}

/** « Pains au chocolat » : en tête de phrase. */
export function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** « 1 croissant », « 10 pains au chocolat », « 250 g de saumon ». */
export function quantityOf(quantity: number, name: string, unit: OrderSaleUnit = 'piece'): string {
  if (unit === 'weight') {
    return `${saleQuantityLabel(quantity, unit)} de ${lower(name)}`;
  }
  return `${String(quantity)} ${quantity > 1 ? pluralName(name) : lower(name)}`;
}

/** « 1 remplacé », « 4 remplacés ». */
export function replacedCount(quantity: number): string {
  return `${String(quantity)} remplacé${quantity > 1 ? 's' : ''}`;
}

/** « 3 lignes sans changement masquées ». */
export function hiddenLinesSentence(count: number): string {
  const s = count > 1 ? 's' : '';
  return `${String(count)} ligne${s} sans changement masquée${s}`;
}

/** Un montant de ligne : « −1,36 € », « +6,30 € », « — » quand il est nul. */
export function effectLabel(cents: number): string {
  return cents === 0 ? '—' : signedEuros(cents);
}

/** Le ton d'un montant, doublé par son signe : la couleur ne parle jamais seule. */
export type AmountTone = 'less' | 'more' | 'none';

export function amountTone(cents: number): AmountTone {
  return cents < 0 ? 'less' : cents > 0 ? 'more' : 'none';
}

/** « 0,34 € » : un prix unitaire HT, tel que servi (jusqu'à cinq décimales). */
export function unitPriceShort(unitPriceMillicents: number): string {
  return formatMillicents(unitPriceMillicents);
}

/** « 3 jus de pomme », puis « (1 payé, 2 offerts) » quand une part est offerte. */
function sharedQuantityOf(
  quantity: number,
  name: string,
  unit: OrderSaleUnit,
  share: ReplacementShare | null,
): string {
  const said = quantityOf(quantity, name, unit);
  return share === null ? said : `${said} (${shareLabelOf(share)})`;
}

/**
 * Une ligne du détail chiffré d'un remplacement ; `null` pour l'écart de quantité (dit
 * ailleurs). `share` : la part offerte du remplaçant ; son prix ne se dit que s'il se paie.
 */
export function ledgerEntryLabel(
  entry: DeliveredReviewLedgerEntryView,
  original: { readonly productName: string; readonly saleUnit: OrderSaleUnit },
  share: ReplacementShare | null = null,
): string | null {
  switch (entry.kind) {
    case 'quantity':
      return null;
    case 'not_invoiced':
      return `${quantityOf(entry.quantity, original.productName, original.saleUnit)} non facturés`;
    case 'replacement': {
      const replacements = sharedQuantityOf(
        entry.quantity,
        entry.productName,
        entry.saleUnit,
        share,
      );
      if (entry.originalKept) {
        return `${replacements} en plus des ${pluralName(original.productName)}`;
      }
      if (share?.paid === 0) {
        return replacements;
      }
      return entry.pricing === 'as_ordered'
        ? `${replacements}, au prix des ${pluralName(original.productName)}`
        : `${replacements} à ${unitPriceShort(entry.unitPriceMillicents)}`;
    }
  }
}

function shown(quantity: number | undefined): string {
  return quantity === undefined ? '—' : String(quantity);
}

/** Une ligne de la synthèse « Ce que paiera le client » ; `shares` : les remplaçants en partie offerts. */
export function changeLabel(
  change: DeliveredReviewChangeView,
  shares: ReadonlyMap<string, ReplacementShare> = new Map(),
): string {
  switch (change.kind) {
    case 'quantity':
      return `${change.productName} · ${String(change.quantityAfter)} au lieu de ${String(change.quantityBefore)}`;
    case 'replacement': {
      const replacements = sharedQuantityOf(
        change.replacementQuantity,
        change.replacementName,
        'piece',
        shares.get(change.replacementSku) ?? null,
      );
      if (change.originalKept) {
        return `${replacements}, ${pluralName(change.productName)} gardés`;
      }
      // Toutes les quantités sont celles du serveur ; une absente s'écrit « — ».
      const unreplaced =
        change.unreplacedQuantity === 0 ? '' : `, ${shown(change.unreplacedQuantity)} non livrés`;
      return `${change.productName} · ${shown(change.deliveredQuantity)} au lieu de ${shown(change.orderedQuantity)}, ${shown(change.replacedQuantity)} remplacés par ${replacements}${unreplaced}`;
    }
    case 'extra':
      return `En plus · ${quantityOf(change.quantity, change.productName)}`;
    case 'customer_discount':
      // Le libellé du serveur, tel quel (« Remise du client, recalculée sur le nouveau montant »).
      return change.label;
  }
}

/** « décembre » : le mois de la facture, celui du bon remis, à l'heure de Paris. */
export function invoiceMonth(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', { month: 'long', timeZone: 'Europe/Paris' }).format(
    new Date(iso),
  );
}

/** « 28 novembre » : le jour du bon remis, à l'heure de Paris. */
export function deliveredDay(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'Europe/Paris',
  }).format(new Date(iso));
}

/** Insensible à la casse et aux accents. */
export function normalized(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');
}

/** Le nom découpé autour de la partie trouvée, pour la mettre en gras. */
export function matchParts(
  name: string,
  term: string,
): { readonly pre: string; readonly mid: string; readonly post: string } {
  const query = normalized(term.trim());
  const at = query === '' ? -1 : normalized(name).indexOf(query);
  return at < 0
    ? { pre: name, mid: '', post: '' }
    : {
        pre: name.slice(0, at),
        mid: name.slice(at, at + query.length),
        post: name.slice(at + query.length),
      };
}
