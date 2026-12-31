import type { CustomerSkuStat } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ParticularStandingReader } from "../../../account/domain/ports/particular-standing.reader.js";
import { PUBLIC_VIEWER } from "../../../catalog/domain/catalog-viewer.js";
import { ProductCatalogReader } from "../../../catalog/domain/ports/product-catalog.reader.js";
import { SaleReferenceSuccessionReader } from "../../../catalog/domain/ports/sale-reference-succession.reader.js";
import { CustomerSkuReader } from "../../domain/ports/customer-sku.reader.js";
import { customerHabitsOf } from "../services/customer-habits.js";
import { ensureParticular } from "../services/particular-buyer-wall.js";
import { ListParticularSkusQuery } from "./list-particular-skus.query.js";

/**
 * Les habitudes d'achat d'un particulier, rejointes au rayon public.
 *
 * @throws {CounterParticularNotFoundError} aucune fiche sous cet identifiant.
 * @throws {CounterBuyerIsCompanyMemberError} la fiche est rattachée à une société.
 * @throws {CounterParticularDisabledError} la fiche est désactivée.
 */
@QueryHandler(ListParticularSkusQuery)
export class ListParticularSkusHandler implements IQueryHandler<
  ListParticularSkusQuery,
  readonly CustomerSkuStat[]
> {
  constructor(
    private readonly particulars: ParticularStandingReader,
    private readonly habits: CustomerSkuReader,
    private readonly catalog: ProductCatalogReader,
    private readonly lineage: SaleReferenceSuccessionReader,
  ) {}

  async execute({ buyerUserId }: ListParticularSkusQuery): Promise<readonly CustomerSkuStat[]> {
    await ensureParticular(this.particulars, buyerUserId);
    const counted = await this.habits.byParticular(buyerUserId);
    return counted.length === 0
      ? []
      : customerHabitsOf({ catalog: this.catalog, lineage: this.lineage }, counted, PUBLIC_VIEWER);
  }
}
