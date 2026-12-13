import { PublishedProductWouldBreakError } from "../errors/publication-errors.js";
import type { PublicationFacts } from "../ports/publication-requirements.js";
import { brokenGaps, publicationGaps, type PublicationGap } from "../services/publication-gaps.js";
import type { Product } from "./product.js";
import type { ProductLifecycle } from "./product-lifecycle.js";

/**
 * **La mise en ligne d'un produit** (`plan-catalogue.md`, § 5.6, § 5.7) : la
 * règle de publication, publier, dépublier — et la garde qui fait qu'un
 * produit en ligne reste modifiable sans devenir incomplet. Le délégué du
 * produit ; le gabarit de sa catégorie lui est APPORTÉ (`PublicationFacts`).
 */
export class ProductPublication {
  constructor(
    private readonly product: Product,
    private readonly lifecycle: ProductLifecycle,
  ) {}

  /** Ce qui manque au produit pour être en ligne ; vide : il est publiable. */
  gaps(facts: PublicationFacts): PublicationGap[] {
    return publicationGaps(this.product, facts.category, facts.axes);
  }

  /**
   * @throws {ProductNotPublishableError} la liste des manques.
   * @throws {ProductArchivedError} un archivé se restaure, puis se publie.
   * @returns `false` s'il était déjà en ligne.
   */
  publish(facts: PublicationFacts): boolean {
    return this.lifecycle.publish(this.product.name.fr, this.gaps(facts));
  }

  /** @throws {ProductNotPublishedError} un produit qui n'est pas en ligne. */
  unpublish(): void {
    this.lifecycle.unpublish(this.product.name.fr);
  }

  /**
   * **Un produit en ligne reste modifiable, sous la règle.** Après un geste,
   * refuse ce qu'il a cassé : un manque qui n'existait pas avant, ou qui cite
   * une déclinaison ou une couleur de plus (`brokenGaps`). Un manque déjà là
   * — le gabarit a changé depuis la publication (§ 5.3) — ne bloque rien.
   * Sans effet sur un produit qui n'est pas (ou plus) en ligne.
   *
   * @param before les manques avant le geste, calculés sur le produit chargé.
   * @param facts le gabarit et les couleurs après le geste (la catégorie a pu changer).
   * @throws {PublishedProductWouldBreakError}
   */
  assertKept(before: readonly PublicationGap[], facts: PublicationFacts): void {
    if (this.lifecycle.status !== "published") {
      return;
    }
    const broken = brokenGaps(before, this.gaps(facts));
    if (broken.length > 0) {
      throw new PublishedProductWouldBreakError(this.product.name.fr, broken);
    }
  }
}
