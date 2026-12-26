import { BusinessError } from "../../../../platform/shared/errors/app-error.js";

/**
 * **Un article du panier ne se commande pas pour aujourd'hui** : le jour même
 * des particuliers est limité à une sélection, et il n'en est pas (décidé par
 * Hugo le 2026-12-26). Lu dans la boutique : le message nomme l'article et les
 * deux sorties.
 */
export class SameDayArticleClosedError extends BusinessError {
  constructor(readonly articles: readonly string[]) {
    const named = articles.map((name) => `« ${name} »`).join(", ");
    super(
      "orders.same_day_article_closed",
      articles.length === 1
        ? `${named} ne se commande pas pour aujourd'hui : retirez-le du panier, ou choisissez une journée à partir de demain.`
        : `${named} ne se commandent pas pour aujourd'hui : retirez-les du panier, ou choisissez une journée à partir de demain.`,
    );
  }
}
