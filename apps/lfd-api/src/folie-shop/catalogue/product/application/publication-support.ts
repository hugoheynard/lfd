import { Injectable } from "@nestjs/common";

import type { Product } from "../domain/entities/product.js";
import { ProductCategoryNotFoundError } from "../domain/errors/product-errors.js";
import { ProductAxisSources } from "../domain/ports/product-axis-sources.js";
import {
  PublicationRequirements,
  type CategoryRequirements,
  type PublicationFacts,
} from "../domain/ports/publication-requirements.js";
import type { PublicationGap } from "../domain/services/publication-gaps.js";
import { axisFactsOf } from "./product-support.js";

/**
 * **Ce que la règle de publication lit hors du produit** : le gabarit de sa
 * catégorie et les noms de ses couleurs, au moment du geste. Un seul endroit
 * pour l'apporter, que la publication et la garde d'un produit en ligne
 * partagent (`changeProduct`).
 */
@Injectable()
export class PublicationCheck {
  constructor(
    private readonly requirements: PublicationRequirements,
    private readonly sources: ProductAxisSources,
  ) {}

  /** @throws {ProductCategoryNotFoundError} sa catégorie n'existe pas (la base l'interdit). */
  async requirementsOf(product: Product): Promise<CategoryRequirements> {
    const category = await this.requirements.of(product.categoryId);
    if (category === null) {
      throw new ProductCategoryNotFoundError(product.categoryId);
    }
    return category;
  }

  async factsFor(product: Product): Promise<PublicationFacts> {
    return {
      category: await this.requirementsOf(product),
      axes: await axisFactsOf(this.sources, product),
    };
  }

  /** Les manques du produit à cet instant, quel que soit son état : ce que l'écran montre. */
  async gapsOf(product: Product): Promise<readonly PublicationGap[]> {
    return product.publication.gaps(await this.factsFor(product));
  }

  /** Les manques d'un produit en ligne avant le geste ; `null` s'il n'est pas en ligne : rien à garder. */
  async gapsIfPublished(product: Product): Promise<readonly PublicationGap[] | null> {
    if (product.status !== "published") {
      return null;
    }
    return product.publication.gaps(await this.factsFor(product));
  }
}
