/**
 * Les mots des **trois rattrapages du livré** (plan
 * `documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) : « Corriger le livré », « Des articles en plus » et « Un article
 * remplacé » — leurs motifs, ce que leur aperçu dit du prix, du jour et du
 * port, et ce que la carte d'une proposition montre de leur acte.
 *
 * Rien n'est calculé ici : les prix, les totaux, le jour de réception et
 * l'instant du prix arrivent du serveur. Ce fichier ne fait que les DIRE,
 * pour que les dialogues et « À valider » ne puissent pas les dire
 * différemment.
 */

import { saleQuantityLabel } from '@lfd/b2b-ui/catalog';
import { formatMillicents, formatVatPercent, offeredShareLabel } from '@lfd/b2b-ui/order';
import {
  DELIVERED_CORRECTION_REASON_CODES,
  DELIVERED_CORRECTION_REASON_LABELS,
  DELIVERED_REVIEW_REASON_CODES,
  DELIVERED_REVIEW_REASON_LABELS,
  DELIVERED_SUPPLEMENT_REASON_CODES,
  DELIVERED_SUPPLEMENT_REASON_LABELS,
  instantToLocal,
  SUBSTITUTION_CEILING_LABEL,
  SUBSTITUTION_REASON_CODES,
  SUBSTITUTION_REASON_LABELS,
  type DeliveredCorrectionActView,
  type DeliveredCorrectionReasonCode,
  type DeliveredReviewActView,
  type DeliveredReviewReasonCode,
  type DeliveredSupplementActView,
  type DeliveredSupplementReasonCode,
  type OrderSaleUnit,
  type SubstitutionActView,
  type SubstitutionPricing,
  type SubstitutionReadPricing,
  type SubstitutionReasonCode,
} from '@lfd/contracts';
import type { FoldSelectOption } from 'fold-ng';

import { civilDayLabel } from '../../comptabilite/handover-adjustment-wording';
import { euros } from '../../comptabilite/invoice-dossier-format';
import { movedOrderLine, seenGestureLine } from './delivered-review-gesture-wording';

/** Les motifs d'un livré corrigé, dans l'ordre du contrat. */
export const DELIVERED_CORRECTION_REASON_OPTIONS: readonly FoldSelectOption<DeliveredCorrectionReasonCode>[] =
  DELIVERED_CORRECTION_REASON_CODES.map((code) => ({
    value: code,
    label: DELIVERED_CORRECTION_REASON_LABELS[code],
  }));

/** Les motifs de « Des articles en plus », dans l'ordre du contrat. */
export const DELIVERED_SUPPLEMENT_REASON_OPTIONS: readonly FoldSelectOption<DeliveredSupplementReasonCode>[] =
  DELIVERED_SUPPLEMENT_REASON_CODES.map((code) => ({
    value: code,
    label: DELIVERED_SUPPLEMENT_REASON_LABELS[code],
  }));

/** Les motifs d'un article remplacé, dans l'ordre du contrat. */
export const SUBSTITUTION_REASON_OPTIONS: readonly FoldSelectOption<SubstitutionReasonCode>[] =
  SUBSTITUTION_REASON_CODES.map((code) => ({
    value: code,
    label: SUBSTITUTION_REASON_LABELS[code],
  }));

/** Les motifs de « Revoir le bon remis » : l'union des trois gestes, dans l'ordre du contrat. */
export const DELIVERED_REVIEW_REASON_OPTIONS: readonly FoldSelectOption<DeliveredReviewReasonCode>[] =
  DELIVERED_REVIEW_REASON_CODES.map((code) => ({
    value: code,
    label: DELIVERED_REVIEW_REASON_LABELS[code],
  }));

/** Le prix d'un remplacement, tel que la saisie le propose et que la carte le relit. */
export const SUBSTITUTION_PRICING_LABELS: Readonly<Record<SubstitutionPricing, string>> = {
  as_ordered: 'Au prix de l’article d’origine',
  replacement: 'Au prix de l’article de remplacement',
};

/** Les deux prix d'un remplacement, sans défaut : l'équipe choisit. */
export const SUBSTITUTION_PRICING_OPTIONS: readonly FoldSelectOption<SubstitutionPricing>[] = [
  { value: 'as_ordered', label: SUBSTITUTION_PRICING_LABELS.as_ordered },
  { value: 'replacement', label: SUBSTITUTION_PRICING_LABELS.replacement },
];

/**
 * Le prix choisi, ou `null` pour une proposition rangée avant le choix
 * (`legacy_ceiling`) : elle n'en a pas, et la carte n'en dit rien.
 */
export function substitutionPricingLabel(pricing: SubstitutionReadPricing): string | null {
  return pricing === 'legacy_ceiling' ? null : SUBSTITUTION_PRICING_LABELS[pricing];
}

/** L'unité d'un article saisi par sa référence : la pièce, ou le gramme d'un article au poids. */
export const SALE_UNIT_OPTIONS: readonly FoldSelectOption<OrderSaleUnit>[] = [
  { value: 'piece', label: 'À la pièce' },
  { value: 'weight', label: 'Au poids, en grammes' },
];

/** « Croissant », « Saumon fumé, en grammes » : le libellé d'une quantité à saisir. */
export function quantityFieldLabel(productName: string, unit: OrderSaleUnit): string {
  return unit === 'weight' ? `${productName}, en grammes` : productName;
}

/**
 * « Commandé : 5 — sur le bon remis : 4 » : ce qui borne et pré-remplit la saisie.
 * « 5 dont 3 offerts » pour un article payé ET offert.
 */
export function deliveredFieldHint(
  ordered: number,
  handedOver: number,
  unit: OrderSaleUnit,
  orderedOffered?: number,
): string {
  const share = orderedOffered === undefined ? '' : ` ${offeredShareLabel(orderedOffered)}`;
  return (
    `Commandé : ${saleQuantityLabel(ordered, unit)}${share} — sur le bon remis : ` +
    saleQuantityLabel(handedOver, unit)
  );
}

/**
 * Ce que dit le champ d'une quantité au-delà du commandé — un brouillon
 * rejoué sur un bon qui a changé : la quantité reste saisie, la simulation
 * attend.
 */
export function aboveOrderedMessage(ordered: number, unit: OrderSaleUnit): string {
  return `Au-delà du commandé (${saleQuantityLabel(ordered, unit)}) : la simulation attend.`;
}

/** L'écart d'un brouillon sur un article qui n'est plus sur le bon : il est retiré. */
export function droppedChangeSentence(sku: string): string {
  return `${sku} n’est plus sur le bon : son écart est retiré.`;
}

/**
 * « Au prix du 12 novembre 2026, jour où la commande d'origine a été
 * passée. » — ou, quand aucun tarif n'existait ce jour-là pour un article,
 * le prix d'aujourd'hui, dit comme tel (Hugo, 2026-11-30).
 */
export function pricedAsOfSentence(pricedAsOf: string, pricedToday = false): string {
  const day = instantToLocal(new Date(pricedAsOf)).day;
  return pricedToday
    ? `Au prix d’aujourd’hui (${civilDayLabel(day)}) : aucun tarif n’existait au jour de la commande d’origine.`
    : `Au prix du ${civilDayLabel(day)}, jour où la commande d’origine a été passée.`;
}

/** « Remis le 13 novembre 2026, comme la commande d'origine. » */
export function receivedOnSentence(receivedOn: string): string {
  return `Remis le ${civilDayLabel(receivedOn)}, comme la commande d’origine.`;
}

/** Le complément ne porte jamais de frais de port (§ 35). */
export const NO_DELIVERY_FEE_SENTENCE = 'Sans frais de port.';

/** « 1,25 € HT », « 24,00 € HT le kg » : le prix unitaire d'une ligne du complément. */
export function unitPriceLabel(unitPriceMillicents: number, unit: OrderSaleUnit): string {
  const price = `${formatMillicents(unitPriceMillicents)} HT`;
  return unit === 'weight' ? `${price} le kg` : price;
}

/** « 5,5 % » — un taux de ligne, en pourcentage. */
export function vatLabel(vatRate: number): string {
  return formatVatPercent(vatRate);
}

/** Les remises habituelles du client, rejouées sur le complément ; `null` sans remise. */
export function replayedDiscountSentence(discountCents: number): string | null {
  return discountCents > 0 ? `Remises du client rejouées : −${euros(discountCents)} HT.` : null;
}

/** La remise qui ramène le remplaçant au prix de l'article remplacé ; `null` sans remise. */
export function ceilingSentence(ceilingCents: number): string | null {
  return ceilingCents > 0 ? `${SUBSTITUTION_CEILING_LABEL} : −${euros(ceilingCents)} HT.` : null;
}

/** « 42,50 € → 25,50 € » : le facturable TTC d'un bon, avant puis après. */
export function billableChange(beforeCents: number, afterCents: number): string {
  return `${euros(beforeCents)} → ${euros(afterCents)}`;
}

/** Ce que la carte d'une proposition dit de son acte : un intitulé, et une ligne par article. */
export interface ActDetail {
  readonly label: string;
  readonly lines: readonly string[];
}

/** Un acte des trois gestes du livré. */
export type DeliveredActView =
  | DeliveredCorrectionActView
  | DeliveredSupplementActView
  | SubstitutionActView
  | DeliveredReviewActView;

/**
 * L'acte d'une proposition, article par article. L'acte ne porte que des
 * références (le nom de l'article n'est pas figé avec lui) : la carte les
 * écrit telles quelles, et ses deux totaux disent l'argent.
 */
export function deliveredActDetails(act: DeliveredActView): readonly ActDetail[] {
  switch (act.gesture) {
    case 'delivered_correction':
      return [
        {
          label: 'Vraiment parti',
          lines: act.departing.map((line) => `${line.sku} — ${String(line.quantity)}`),
        },
      ];
    case 'supplement':
      return [
        {
          label: 'Livré en plus',
          lines: act.lines.map(
            (line) => `${line.sku} — ${saleQuantityLabel(line.quantity, line.saleUnit)}`,
          ),
        },
      ];
    case 'substitution': {
      const replaced = `${act.replaced.sku} — ${String(act.replaced.quantity)}`;
      const replacement = `${act.replacement.sku} — ${saleQuantityLabel(
        act.replacement.quantity,
        act.replacement.saleUnit,
      )}`;
      const ceiling = ceilingSentence(act.seen.ceilingCents);
      const pricing = substitutionPricingLabel(act.seen.pricing);
      return [
        { label: 'Remplacement', lines: [`${replaced}, remplacé par ${replacement}`] },
        ...(pricing === null ? [] : [{ label: 'Prix', lines: [pricing] }]),
        ...(ceiling === null ? [] : [{ label: 'Plafond', lines: [ceiling] }]),
      ];
    }
    case 'delivered_review':
      return deliveredReviewDetails(act);
  }
}

/**
 * Les gestes commerciaux que l'auteur a vus, avant puis après, et les commandes
 * ramenées — lus dans `seen`, que le second validateur engage.
 */
function seenGestureDetails({ seen }: DeliveredReviewActView): readonly ActDetail[] {
  const gestures = seen.noteGestures;
  const moved = seen.movedGestureOrders ?? [];
  const linesOf = (side: 'before' | 'after'): readonly string[] => {
    const lines = (gestures?.[side] ?? []).map(seenGestureLine);
    return lines.length === 0 ? ['Aucun'] : lines;
  };
  return [
    ...(gestures === undefined
      ? []
      : [
          { label: 'Gestes commerciaux, avant', lines: linesOf('before') },
          { label: 'Gestes commerciaux, après', lines: linesOf('after') },
        ]),
    { label: 'Ramenées sur ce bon', lines: moved.map(movedOrderLine) },
  ];
}

/**
 * Une revue du bon remis : le livré, les remplacements, les articles en plus,
 * les gestes commerciaux, et le prix.
 */
function deliveredReviewDetails(act: DeliveredReviewActView): readonly ActDetail[] {
  // « Offert » est refusé avant toute proposition : aucune revue rangée ne le porte.
  const pricing =
    act.replacementPricing === null || act.replacementPricing === 'offered'
      ? null
      : substitutionPricingLabel(act.replacementPricing);
  const ceiling = ceilingSentence(act.seen.ceilingCents);
  const groups: readonly ActDetail[] = [
    {
      label: 'Vraiment parti',
      lines: act.corrections.map((line) => `${line.sku} — ${String(line.delivered)}`),
    },
    {
      label: 'Remplacement',
      lines: act.replacements.map(
        (line) =>
          `${line.replacedSku} — ${String(line.replacedQuantity)}, remplacé par ` +
          `${line.replacementSku} — ${saleQuantityLabel(line.replacementQuantity, line.replacementSaleUnit)}` +
          (line.originalKept ? ', l’article d’origine laissé au client' : ''),
      ),
    },
    {
      label: 'Livré en plus',
      lines: act.extras.map(
        (line) => `${line.sku} — ${saleQuantityLabel(line.quantity, line.saleUnit)}`,
      ),
    },
    ...seenGestureDetails(act),
    ...(pricing === null ? [] : [{ label: 'Prix', lines: [pricing] }]),
    ...(ceiling === null ? [] : [{ label: 'Plafond', lines: [ceiling] }]),
  ];
  return groups.filter((group) => group.lines.length > 0);
}
