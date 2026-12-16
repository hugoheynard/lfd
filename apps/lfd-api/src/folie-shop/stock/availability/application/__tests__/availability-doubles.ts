import {
  BinStockReader,
  type BinStock,
  type BinStockFilter,
} from "../../domain/ports/bin-stock.reader.js";

/**
 * Les pièces par adresse, filtrées comme la requête : un critère absent ne
 * filtre pas, un critère présent exclut le reste. Un geste qui oublie son
 * filtre voit donc les pièces des autres emplacements, comme avec la base.
 */
export class InMemoryBinStock extends BinStockReader {
  readonly levels: BinStock[] = [];
  /** Les filtres reçus, pour dire ce que le geste a vraiment demandé. */
  readonly asked: BinStockFilter[] = [];

  placed({ locationIds, skus }: BinStockFilter): Promise<readonly BinStock[]> {
    this.asked.push({
      ...(locationIds === undefined ? {} : { locationIds }),
      ...(skus === undefined ? {} : { skus }),
    });
    return Promise.resolve(
      this.levels.filter(
        (level) =>
          (locationIds === undefined || locationIds.includes(level.locationId)) &&
          (skus === undefined || skus.includes(level.sku)),
      ),
    );
  }
}
