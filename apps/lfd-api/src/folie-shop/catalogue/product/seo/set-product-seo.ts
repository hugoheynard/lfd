import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import type { LocalizedInput } from "../../shared/domain/localized-text.js";
import { changed, changeProduct, productFact } from "../application/product-support.js";
import { PublicationCheck } from "../application/publication-support.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { PRODUCT_FACTS } from "../domain/product-facts.js";

export class SetProductSeoCommand {
  constructor(
    readonly productId: string,
    readonly title: LocalizedInput | null,
    readonly description: LocalizedInput | null,
  ) {}
}

/**
 * Pose le titre et la description de la page du produit pour les moteurs de
 * recherche (`plan-catalogue.md`, § 5.9) ; `null` : la boutique prend le nom,
 * ou le début de la description. Le fait les fige en français.
 */
@CommandHandler(SetProductSeoCommand)
export class SetProductSeoHandler implements ICommandHandler<SetProductSeoCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly publication: PublicationCheck,
  ) {}

  execute(command: SetProductSeoCommand): Promise<void> {
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    return changeProduct(writing, command.productId, (product) => {
      if (!product.address.setSeo(command.title, command.description)) {
        return changed([]);
      }
      const { seo } = product.address;
      return changed([
        productFact(product, PRODUCT_FACTS.seoChanged, {
          seoTitle: seo.title?.fr ?? null,
          seoDescription: seo.description?.fr ?? null,
        }),
      ]);
    });
  }
}
