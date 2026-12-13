import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { requireProduct } from "../application/product-support.js";
import { PublicationCheck } from "../application/publication-support.js";
import type { ListedProductStatus } from "../domain/entities/product-snapshot.js";
import { ProductNotFoundError } from "../domain/errors/product-errors.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import type { PublicationGap } from "../domain/services/publication-gaps.js";

export class GetPublicationGapsQuery {
  constructor(readonly productId: string) {}
}

/** Ce que l'écran lit : l'état du produit et ce qui lui manque pour être en ligne. */
export interface PublicationGapsView {
  readonly status: ListedProductStatus;
  /** Vide : publiable (ou en ligne et complet). */
  readonly gaps: readonly PublicationGap[];
}

/**
 * **« Est-il publiable ? »** (`plan-catalogue.md`, § 5.6) — la liste des
 * manques, chacun nommé, avec ses SKU ou ses couleurs : l'écran les montre
 * avant que l'équipe tente la mise en ligne. La règle porte sur l'agrégat :
 * la lecture le charge par son dépôt, sans rien écrire. Un produit en ligne
 * peut avoir des manques, si le gabarit de sa catégorie a changé depuis
 * (§ 5.3).
 */
@QueryHandler(GetPublicationGapsQuery)
export class GetPublicationGapsHandler implements IQueryHandler<
  GetPublicationGapsQuery,
  PublicationGapsView
> {
  constructor(
    private readonly products: ProductRepository,
    private readonly publication: PublicationCheck,
  ) {}

  async execute(query: GetPublicationGapsQuery): Promise<PublicationGapsView> {
    const product = await requireProduct(this.products, query.productId);
    const { status } = product;
    if (status === "deleted") {
      throw new ProductNotFoundError(product.id);
    }
    const gaps = product.publication.gaps(await this.publication.factsFor(product));
    return { status, gaps };
  }
}
