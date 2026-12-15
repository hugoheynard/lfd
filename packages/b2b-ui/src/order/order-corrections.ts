import type {
  AdminCorrectedArticle,
  AdminOrderAdjustments,
  AdminOrderBillable,
  CustomerOrderView,
} from '@lfd/contracts';

import { saleQuantityLabel } from '../catalog/sale-terms';
import { formatCents } from './order-format';
import type { TotalRow } from './order-pricing';

/**
 * **Un article corrigé, gestes commerciaux compris** : des articles partis sur
 * un complément de geste (`gestures`) ont bien été livrés, mais ce n'est pas
 * ce bon qui les dit. `delivered` les compte ; `mention` dit où ils sont :
 * « 50 en geste commercial, voir ORD-788 », `null` sans geste.
 */
export function correctedArticleGestures(article: AdminCorrectedArticle): {
  readonly delivered: number;
  readonly mention: string | null;
} {
  const gestures = article.gestures ?? [];
  return {
    delivered: gestures.reduce((sum, gesture) => sum + gesture.quantity, article.delivered),
    mention:
      gestures.length === 0
        ? null
        : gestures
            .map(
              ({ quantity, orderNumber }) =>
                `${saleQuantityLabel(quantity, article.saleUnit)} en geste commercial, voir ${orderNumber}`,
            )
            .join(', '),
  };
}

/**
 * **Ce que la correction du livré EN VIGUEUR a changé**, par SKU : « 80
 * commandés · 50 livrés » (« 1,25 kg commandés · 750 g livrés » au poids). Des
 * articles partis sous un geste commercial comptent livrés : « 50 commandés ·
 * 50 livrés, dont 50 en geste commercial, voir ORD-788 ».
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
        article.sku,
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
 * chiffre pas de TTC, F5), en TTC sinon. `null` sans facturable, ou quand il
 * égale le total de la commande — une seconde ligne identique ferait chercher
 * un écart qui n'existe pas.
 */
export function billedTotalRow(
  order: Pick<CustomerOrderView, 'settlement' | 'totalCents'>,
  billable: AdminOrderBillable | null,
): TotalRow | null {
  if (billable === null || billable.totalCents === order.totalCents) return null;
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
