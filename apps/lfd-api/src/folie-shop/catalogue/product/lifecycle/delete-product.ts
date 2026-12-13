import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { changed, changeProduct, productFact } from "../application/product-support.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { PRODUCT_FACTS } from "../domain/product-facts.js";

export class DeleteProductCommand {
  constructor(readonly productId: string) {}
}

/**
 * Supprime un produit archivé : il sort de tous les écrans, la ligne et ses
 * SKU restent, et le journal garde sa racine et son nom (§ 5.7). Ses
 * déclinaisons non supprimées le sont avec lui : leurs codes-barres et leurs
 * combinaisons sont libérés, et le fait cite leurs SKU. Rejouée, la
 * suppression bute sur un produit qui n'existe plus (404).
 */
@CommandHandler(DeleteProductCommand)
export class DeleteProductHandler implements ICommandHandler<DeleteProductCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: DeleteProductCommand): Promise<void> {
    const writing = { products: this.products, journal: this.journal, uow: this.uow };
    return changeProduct(writing, command.productId, (product) => {
      const released = product.delete();
      return changed([
        productFact(product, PRODUCT_FACTS.deleted, {
          code: product.code,
          releasedSkus: released.map((variant) => variant.sku),
        }),
      ]);
    });
  }
}
