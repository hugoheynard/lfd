import type { AdminOrderAdjustments, AdminOrderBillable, CustomerOrderView } from '@lfd/contracts';

import { saleQuantityLabel } from '../catalog/sale-terms';
import { formatCents } from './order-format';
import type { TotalRow } from './order-pricing';

/**
 * **Ce que la correction du livré EN VIGUEUR a changé**, par SKU : « 80
 * commandés · 50 livrés » (« 1,25 kg commandés · 750 g livrés » au poids).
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
    (current?.articles ?? []).map((article) => [
      article.sku,
      `${saleQuantityLabel(article.ordered, article.saleUnit)} commandés · ` +
        `${saleQuantityLabel(article.delivered, article.saleUnit)} livrés`,
    ]),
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
