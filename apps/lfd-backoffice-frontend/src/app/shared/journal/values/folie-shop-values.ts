import { domain, type ValueFamily } from './value-domain';

/** **La Folie Shop** — les achats (famille `folieShopPurchasing` du catalogue des faits). */

/** La nature d'un frais d'approche (`folie-shop/plan-stock.md`, § 4.5). */
export const LANDED_COST_KIND = domain('nature d’un frais d’approche', {
  freight: 'Fret',
  customs_duty: 'Douane',
  forwarding: 'Transitaire',
  insurance: 'Assurance',
  other: 'Autre',
});

export const FOLIE_SHOP_VALUES: ValueFamily = { enums: [LANDED_COST_KIND] };
