import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { changed, changeProduct, productFact } from "../application/product-support.js";
import { PublicationCheck } from "../application/publication-support.js";
import { ProductSlugHolders } from "../domain/ports/product-slug-holders.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { PRODUCT_FACTS } from "../domain/product-facts.js";
import { assertProductSlugFree } from "../domain/services/product-slug.js";

export class ChangeProductSlugCommand {
  constructor(
    readonly productId: string,
    readonly slug: string,
  ) {}
}

/**
 * Donne ou change l'adresse de la page du produit (`plan-catalogue.md`,
 * § 5.9). L'ancienne reste à lui et redirige tant qu'il est en ligne ; une
 * adresse tenue ou tenue jadis par un autre produit, même supprimé, est
 * refusée — la base tient la course entre deux saisies.
 *
 * Le fait dit l'ancienne (`null` : la première) et la nouvelle : c'est ce
 * qu'une redirection lira.
 */
@CommandHandler(ChangeProductSlugCommand)
export class ChangeProductSlugHandler implements ICommandHandler<ChangeProductSlugCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly holders: ProductSlugHolders,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly publication: PublicationCheck,
  ) {}

  execute(command: ChangeProductSlugCommand): Promise<void> {
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    return changeProduct(writing, command.productId, async (product) => {
      const before = product.address.slug;
      if (!product.address.changeSlug(command.slug)) {
        return changed([]);
      }
      const slug = product.address.slug ?? command.slug;
      assertProductSlugFree(slug, await this.holders.holderOf(slug), product.id);
      return changed([productFact(product, PRODUCT_FACTS.slugChanged, { from: before, to: slug })]);
    });
  }
}
