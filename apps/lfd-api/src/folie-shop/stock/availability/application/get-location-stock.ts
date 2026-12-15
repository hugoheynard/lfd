import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type Labelled,
} from "../../../catalogue/channels/index.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { BinStockReader } from "../domain/ports/bin-stock.reader.js";
import { LocationStockReader } from "../domain/ports/location-stock.reader.js";
import { withBins, type StockWithBins } from "./stock-with-bins.js";

export class GetLocationStockQuery {
  constructor(readonly locationId: string) {}
}

/** Tout ce qu'un emplacement tient, SKU par SKU, adresse par adresse ; 404 s'il n'existe pas. */
@QueryHandler(GetLocationStockQuery)
export class GetLocationStockHandler implements IQueryHandler<
  GetLocationStockQuery,
  readonly Labelled<StockWithBins>[]
> {
  constructor(
    private readonly locations: StockLocationRepository,
    private readonly stock: LocationStockReader,
    private readonly bins: BinStockReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({
    locationId,
  }: GetLocationStockQuery): Promise<readonly Labelled<StockWithBins>[]> {
    await requireLocation(this.locations, locationId);
    const [stock, bins] = await Promise.all([
      this.stock.at(locationId),
      this.bins.placed({ locationIds: [locationId] }),
    ]);
    const label = await articleLabeller(this.catalogue, stock);
    return withBins(stock, bins).map(label);
  }
}
