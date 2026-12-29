import type {
  AdminCorrectedArticle,
  AdminCorrectedArticleGesture,
  AdminCorrectedNoteGesture,
  AdminOrderAdjustments,
  AdminOrderBillable,
  CustomerOrderView,
} from '@lfd/contracts';

import { saleQuantityLabel } from '../catalog/sale-terms';
import { formatCents, formatMillicents, orderHeaderTotal } from './order-format';
import { articleKeyOf } from './order-gifts';
import type { TotalRow } from './order-pricing';

/** Points de base dans un pour cent. */
const BASIS_POINTS_PER_PERCENT = 100;

/** « 10 offerts », « 10 à −50 % », « 10 à 0,62 € HT ». */
export function noteGestureLabel(
  gesture: AdminCorrectedNoteGesture,
  saleUnit: AdminCorrectedArticle['saleUnit'],
): string {
  const quantity = saleQuantityLabel(gesture.quantity, saleUnit);
  const value = gesture.value ?? 0;
  switch (gesture.mode) {
    case 'offered':
      return `${quantity} ${gesture.quantity === 1 ? 'offert' : 'offerts'}`;
    case 'percent':
      return `${quantity} à −${(value / BASIS_POINTS_PER_PERCENT).toLocaleString('fr-FR')} %`;
    case 'unit_price':
      return `${quantity} à ${formatMillicents(value)} HT`;
  }
}

/** Un complément de geste : où il est, ou d'où ses articles sont revenus. */
function supplementGestureLabel(
  { quantity, orderNumber, movedToNote }: AdminCorrectedArticleGesture,
  saleUnit: AdminCorrectedArticle['saleUnit'],
): string {
  const held = `${saleQuantityLabel(quantity, saleUnit)} en geste commercial`;
  return movedToNote === true
    ? `${held}, sur ${orderNumber}, depuis repris sur ce bon`
    : `${held}, voir ${orderNumber}`;
}

/**
 * **Un article corrigé, gestes commerciaux compris.** Ceux que le bon porte
 * (`noteGestures`) sont déjà comptés livrés ; des articles partis sur un
 * complément de geste (`gestures`) l'ont bien été aussi, mais ce n'est pas ce
 * bon qui les dit : `delivered` les ajoute. `mention` dit les uns et les
 * autres : « 10 offerts, 10 à −50 % », « 50 en geste commercial, voir
 * ORD-788 » ; `null` sans geste. `reasons` ajoute le motif des gestes du bon,
 * un mot de l'équipe.
 */
export function correctedArticleGestures(
  article: AdminCorrectedArticle,
  { reasons = false }: { readonly reasons?: boolean } = {},
): { readonly delivered: number; readonly mention: string | null } {
  const gestures = article.gestures ?? [];
  const said = [
    ...(article.noteGestures ?? []).map((gesture) => {
      const label = noteGestureLabel(gesture, article.saleUnit);
      return reasons ? `${label} (${gesture.reason})` : label;
    }),
    ...gestures.map((gesture) => supplementGestureLabel(gesture, article.saleUnit)),
  ];
  return {
    delivered: gestures.reduce((sum, gesture) => sum + gesture.quantity, article.delivered),
    mention: said.length === 0 ? null : said.join(', '),
  };
}

/**
 * **Ce que la correction du livré EN VIGUEUR a changé**, par `articleKeyOf` : « 80
 * commandés · 50 livrés » (« 1,25 kg commandés · 750 g livrés » au poids). Des
 * articles à geste commercial comptent livrés : « 50 commandés · 50 livrés,
 * dont 10 offerts, 10 à −50 % », « …, dont 50 en geste commercial, voir
 * ORD-788 » quand un complément les porte.
 *
 * Seule la correction en vigueur compte : une correction remplacée ne dit plus
 * ce qui est parti. Une commande sans rattrapage, un complément, ou une
 * réponse sans `articles` rendent une table vide — la ligne reste muette.
 */
export function correctedLineLabels(
  adjustments: AdminOrderAdjustments | null,
): ReadonlyMap<string, string> {
  if (adjustments?.role !== 'origin') return new Map();
  const current = adjustments.corrections.find((correction) => correction.current);
  return new Map(
    (current?.articles ?? []).map((article) => {
      const { delivered, mention } = correctedArticleGestures(article);
      return [
        articleKeyOf(article),
        `${saleQuantityLabel(article.ordered, article.saleUnit)} commandés · ` +
          `${saleQuantityLabel(delivered, article.saleUnit)} livrés` +
          (mention === null ? '' : `, dont ${mention}`),
      ];
    }),
  );
}

/**
 * **La ligne « Facturé »** des montants, quand le facturable diffère du
 * commandé (`le-pointage-et-les-rattrapages.md`, « Tous les rattrapages sur la
 * fiche de commande ») : un livré corrigé se facture sur ce qui est parti, et
 * la fiche doit le dire à côté du total commandé.
 *
 * Elle parle la langue du pied : en HT pour un pro au compte (le bon ne
 * chiffre pas de TTC, F5), en TTC sinon. `null` sans facturable, quand il égale
 * le total de la commande — une seconde ligne identique ferait chercher un écart
 * qui n'existe pas —, ou quand la commande est facturée hors de l'application :
 * nous n'en facturons rien.
 */
export function billedTotalRow(
  order: Pick<CustomerOrderView, 'settlement' | 'totalCents'>,
  billable: AdminOrderBillable | null,
): TotalRow | null {
  if (billable === null || billable.totalCents === order.totalCents) return null;
  if (order.settlement === 'billed_outside') return null;
  if (order.settlement === 'account' && billable.pretaxCents === undefined) return null;
  return order.settlement === 'account' && billable.pretaxCents !== undefined
    ? {
        key: 'billed',
        label: 'Facturé HT',
        value: formatCents(billable.pretaxCents),
        strong: false,
      }
    : {
        key: 'billed',
        label: 'Facturé TTC',
        value: formatCents(billable.totalCents),
        strong: false,
      };
}

/** Un montant et son assiette. */
export interface OrderHeadAmount {
  readonly cents: number;
  readonly basis: 'HT' | 'TTC';
}

/**
 * **Le montant de tête d'une commande, côté équipe** : le facturé dès qu'il
 * diffère du commandé, que `ordered` garde alors lisible en dessous ; le
 * commandé seul sinon. Les deux dans la langue de l'en-tête : HT pour un pro
 * au compte, TTC sinon. Une commande annulée ne se facture pas : elle garde
 * son montant.
 */
export function orderHeadAmounts(
  order: Pick<CustomerOrderView, 'settlement' | 'status' | 'pretaxCents' | 'totalCents'>,
  billable: AdminOrderBillable | null,
): { readonly total: OrderHeadAmount; readonly ordered: OrderHeadAmount | null } {
  const ordered = orderHeaderTotal(order);
  const billed = ordered.basis === 'HT' ? billable?.pretaxCents : billable?.totalCents;
  if (billed === undefined || billed === ordered.cents || order.status === 'cancelled') {
    return { total: ordered, ordered: null };
  }
  return { total: { cents: billed, basis: ordered.basis }, ordered };
}
