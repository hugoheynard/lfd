import type { ShopCatalogueView, ShopItemView } from "@lfd/contracts";
import type {
  CustomerCataloguePriceView,
  CustomerCataloguePricesView,
} from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { RecognisedShelf } from "../../../catalog/application/recognised-shelf.service.js";
import { ServedCompanyReader } from "../../../catalog/domain/ports/served-company.reader.js";
import { servedServiceForStaff } from "./read-customer-shelf-prices.js";

/**
 * **Le catalogue au prix d'un client, pour l'export de la page Tarifs**
 * (`documentation/pricing/mercuriales/exporter-le-catalogue-du-client.md`).
 *
 * Tout ce que son rayon porte aujourd'hui, article par article, au prix
 * qu'il paierait à la quantité 1 : sa mercuriale, sa remise générale et les
 * promotions en cours, par le calcul qui facture. Rien n'est recalculé : le
 * MÊME rayon, sous la MÊME clé et au même cache que sa boutique et que la
 * saisie de l'équipe (`read-customer-shelf-prices.ts`).
 */
export class ReadCustomerCataloguePricesQuery {
  constructor(readonly companyId: string) {}
}

@QueryHandler(ReadCustomerCataloguePricesQuery)
export class ReadCustomerCataloguePricesHandler implements IQueryHandler<
  ReadCustomerCataloguePricesQuery,
  CustomerCataloguePricesView
> {
  constructor(
    private readonly companies: ServedCompanyReader,
    private readonly shelf: RecognisedShelf,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {OrderCompanyNotFoundError} la société est inconnue.
   * @throws {StaffEntryCompanyClosedError} la société est résiliée.
   * @throws {StaffEntryCompanyArchivedError} la société est supprimée.
   */
  async execute({
    companyId,
  }: ReadCustomerCataloguePricesQuery): Promise<CustomerCataloguePricesView> {
    const audience = await servedServiceForStaff(this.companies, companyId);
    const view = await this.shelf.read(companyId);
    return {
      at: this.clock.now().toISOString(),
      audience,
      items: cataloguePricesOf(view),
    };
  }
}

/** Les articles du rayon, dans l'ordre de ses rayons puis de son affichage. */
export function cataloguePricesOf(view: ShopCatalogueView): readonly CustomerCataloguePriceView[] {
  const shelves = new Map(view.shelves.map((shelf) => [shelf.id, shelf]));
  const rank = (item: ShopItemView): number =>
    shelves.get(item.shelfId)?.position ?? Number.MAX_SAFE_INTEGER;
  return view.items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index)
    .map(({ item }) => ({
      sku: item.sku,
      name: item.name,
      shelfName: shelves.get(item.shelfId)?.name ?? "",
      unitPriceMillicents: item.unitPriceMillicents,
      unitPriceTtcCents: item.unitPriceTtcCents,
      catalogPriceMillicents: item.catalogPriceMillicents ?? null,
      vatRatePercent: item.vatRatePercent,
      saleUnit: item.saleUnit ?? "piece",
      minQuantity: item.minQuantity ?? null,
      promotionNames: item.promotionNames ?? [],
      lockedReason: item.lockedReason ?? null,
    }));
}
