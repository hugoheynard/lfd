/**
 * **Le taux de TVA du catalogue de la Folie Shop** : 20 %, dit en points de
 * base pour rester entier, comme tout montant du dépôt.
 *
 * Décidé par Hugo le 2026-12-13 (`plan-catalogue.md`, § 9.1) : un taux unique
 * pour tout le catalogue, ni sur la catégorie ni sur le produit. Le prix TTC
 * d'une déclinaison s'entend à ce taux. Un goodie alimentaire à 5,5 % n'est
 * pas vendu ; s'il l'était un jour, le taux passerait sur la catégorie par une
 * migration additive. Le taux appliqué à une vente hors de France se décidera
 * à la commande, pas ici.
 */
export const FOLIE_SHOP_VAT_RATE = { basisPoints: 2000 } as const;
