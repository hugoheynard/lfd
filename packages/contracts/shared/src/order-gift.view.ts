/**
 * **Le cadeau d'une commande ou d'un devis, à part des lignes**
 * (`documentation/promotions/plan-une-seule-bouteille.md`, U4).
 *
 * Un écran qui lit `gifts` écarte de `lines` la ligne marquée `gift`, servie à côté
 * pour ceux qui ne le connaissent pas : ce sont les mêmes pièces. Les pièces offertes
 * ne sont comptées dans aucune ligne payée du même article, ni dans aucun total.
 */
export interface QuotedGiftView {
  readonly sku: string;
  readonly productName: string;
  /** Des pièces. */
  readonly quantity: number;
  /** Ce qu'une pièce aurait coûté, HT en millicentimes ; `null` : pas enregistré. */
  readonly unitValueMillicents: number | null;
  /** La même, taxe comprise, en centimes ; `null` pour un pro, ou pas enregistrée. */
  readonly unitValueTtcCents: number | null;
}
