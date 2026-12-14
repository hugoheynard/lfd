import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { ProductRepository } from "../../product/domain/ports/product.repository.js";
import { listingRowsOf } from "../domain/listing-rows.js";
import { ListingProjection } from "../domain/ports/listing-projection.js";
import { ListingRebuildSources } from "../domain/ports/listing-rebuild-sources.js";

export class RebuildListingCommand {}

/**
 * **Récrit la vitrine filtrée** de chaque produit en ligne, et vide celle des
 * produits qui n'y sont plus (`plan-catalogue.md`, § 6.3).
 *
 * Le geste d'entretien de la projection : une fois après le déploiement qui
 * crée la table (elle naît vide, les produits déjà en ligne y entrent ici),
 * puis chaque fois qu'on doute d'elle. Idempotent : il écrit ce que
 * `listingRowsOf` dérive du produit, comme chaque geste. Une transaction par
 * produit, sous le verrou de son chargement : une reconstruction ne retient
 * pas tout le catalogue, et un geste concurrent sur un produit passe avant
 * ou après sa récriture, jamais au milieu. Aucun fait au journal : rien du
 * catalogue ne change.
 */
@CommandHandler(RebuildListingCommand)
export class RebuildListingHandler implements ICommandHandler<RebuildListingCommand, void> {
  constructor(
    private readonly sources: ListingRebuildSources,
    private readonly products: ProductRepository,
    private readonly projection: ListingProjection,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(): Promise<void> {
    for (const id of await this.sources.productIdsToReflect()) {
      await this.uow.run(async () => {
        const product = await this.products.load(id);
        const rows = product === null ? [] : listingRowsOf(product.toPersistence());
        await this.projection.replace(id, rows);
      });
    }
  }
}
