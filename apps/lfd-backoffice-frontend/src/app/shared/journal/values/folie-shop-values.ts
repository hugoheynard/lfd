import { domain, type ValueFamily } from './value-domain';

/** **La Folie Shop** — les achats et le stock (familles `folieShopPurchasing` et `folieShopStock`). */

/** La nature d'un frais d'approche (`folie-shop/plan-stock.md`, § 4.5). */
export const LANDED_COST_KIND = domain('nature d’un frais d’approche', {
  freight: 'Fret',
  customs_duty: 'Douane',
  forwarding: 'Transitaire',
  insurance: 'Assurance',
  other: 'Autre',
});

/** Ce qu'un inventaire compte (`folie-shop/plan-stock.md`, § 5.8). */
export const STOCK_COUNT_SCOPE = domain('ce qu’un inventaire compte', {
  all: 'Tout l’emplacement',
  items: 'Des articles',
  bins: 'Des adresses',
});

/** Pourquoi des pièces sont perdues (`folie-shop/plan-stock.md`, § 5.8). */
export const WRITE_OFF_REASON = domain('motif d’une perte', {
  damaged: 'Abîmé',
  stolen: 'Volé',
  lost: 'Égaré',
  sample: 'Échantillon',
  other: 'Autre',
});

/** Un écart entre le commandé, le reçu et le facturé (`folie-shop/plan-stock.md`, § 4.7). */
export const SUPPLIER_INVOICE_GAP = domain('écart d’une facture fournisseur', {
  unreceived: 'Facturé, non reçu',
  price: 'Prix différent de la commande',
  uninvoiced: 'Reçu, non facturé',
});

/** Pourquoi des pièces repartent chez le fournisseur (`folie-shop/plan-stock.md`, § 4.8). */
export const SUPPLIER_RETURN_REASON = domain('motif d’un retour au fournisseur', {
  defect: 'Défaut',
  wrong_item: 'Erreur de taille ou de couleur',
  surplus: 'Surplus',
});

/** La façon de tenir un kit (`folie-shop/plan-stock.md`, § 7.5). */
export const KIT_MODE = domain('façon de tenir un kit', {
  assembled: 'Assemblé à l’avance',
  virtual: 'Monté à la vente',
});

/** Le verdict d'une pièce rendue par un client (`folie-shop/plan-stock.md`, § 7.3). */
export const CUSTOMER_RETURN_VERDICT = domain('verdict d’un retour client', {
  restocked: 'Remise en vente',
  damaged: 'Abîmée',
  lost: 'Perdue',
});

export const FOLIE_SHOP_VALUES: ValueFamily = {
  enums: [
    LANDED_COST_KIND,
    STOCK_COUNT_SCOPE,
    WRITE_OFF_REASON,
    SUPPLIER_INVOICE_GAP,
    SUPPLIER_RETURN_REASON,
    KIT_MODE,
    CUSTOMER_RETURN_VERDICT,
  ],
};
