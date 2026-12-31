import type { CustomerSkuStat } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CustomerSkuReader } from "../../domain/ports/customer-sku.reader.js";
import { ProductCatalogReader } from "../../../catalog/domain/ports/product-catalog.reader.js";
import { SaleReferenceSuccessionReader } from "../../../catalog/domain/ports/sale-reference-succession.reader.js";
import { customerHabitsOf } from "../services/customer-habits.js";
import { ListCustomerSkusQuery } from "./list-customer-skus.query.js";
import { CatalogViewers } from "../../../catalog/application/catalog-viewers.service.js";
import { CompanySnapshots } from "../../../shared/company-snapshot/domain/company-snapshot.js";
import { requireKnownClient } from "../../../shared/company-snapshot/domain/known-client.js";

/**
 * Les habitudes d'achat d'une société, au lecteur de CE client (`le-sur-mesure.md`, S7) :
 * ce qu'il peut commander, et, verrouillé, ce qui est réservé à un autre compte.
 */
@QueryHandler(ListCustomerSkusQuery)
export class ListCustomerSkusHandler implements IQueryHandler<
  ListCustomerSkusQuery,
  readonly CustomerSkuStat[]
> {
  constructor(
    private readonly habits: CustomerSkuReader,
    private readonly catalog: ProductCatalogReader,
    private readonly lineage: SaleReferenceSuccessionReader,
    private readonly viewers: CatalogViewers,
    private readonly companies: CompanySnapshots,
  ) {}

  async execute(query: ListCustomerSkusQuery): Promise<readonly CustomerSkuStat[]> {
    const counted = await this.habits.byCompany(query.companyId);
    if (counted.length === 0) {
      await requireKnownClient(this.companies, query.companyId);
      return [];
    }
    return customerHabitsOf(
      { catalog: this.catalog, lineage: this.lineage },
      counted,
      await this.viewers.forCompany(query.companyId, "served_and_locked"),
    );
  }
}
