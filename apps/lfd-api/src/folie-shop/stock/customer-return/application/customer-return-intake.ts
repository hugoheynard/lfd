import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { SellingSourcesReader } from "../../fulfillment/domain/ports/selling-sources.reader.js";
import { SourceMovementsReader } from "../../ledger/domain/ports/source-movements.reader.js";
import { StockValues } from "../../ledger/domain/ports/stock-values.js";
import type { StockPlace } from "../../ledger/domain/stock-posting-line.js";
import { requireLocation } from "../../location/application/location-support.js";
import type { StockLocation } from "../../location/domain/entities/stock-location.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { StockDocumentNumbering } from "../../numbering/domain/ports/stock-document-numbering.js";
import { stockDocumentReference } from "../../numbering/domain/stock-document-reference.js";
import type { OrderLineSale } from "../../online-sale/domain/entities/order-line-sale.js";
import { NotSoldWithOrderLineError } from "../../online-sale/domain/errors/online-sale-errors.js";
import { ORDER_LINE_SOURCE_TYPE } from "../../online-sale/domain/order-line.js";
import { OrderLineSaleRepository } from "../../online-sale/domain/ports/order-line-sale.repository.js";
import { QuarantineNotSingleError } from "../../receipt/domain/errors/receipt-errors.js";
import { WarehouseQuarantines } from "../../receipt/domain/ports/warehouse-quarantines.js";
import { StockPostings } from "../../reservation/domain/ports/stock-postings.js";
import { CUSTOMER_RETURN_SOURCE_TYPE } from "../domain/customer-return-facts.js";
import { CustomerReturn, type ReturnPlaces } from "../domain/entities/customer-return.js";
import {
  CustomerReturnPlaceError,
  OrderLineNotSoldError,
} from "../domain/errors/customer-return-errors.js";
import { CustomerReturnRepository } from "../domain/ports/customer-return.repository.js";
import { returnPosting, type SoldValue } from "../domain/services/return-posting.js";
import type { CustomerReturnPayload } from "./record-customer-return.js";

/**
 * **Ce qu'un retour fait au stock** (`plan-stock.md`, § 7.3). À appeler dans
 * une unité de travail.
 *
 * L'ordre des verrous : la valeur des articles vendus, puis la ligne partie,
 * puis le numéro et les soldes. Deux retours de la même pièce se rangent sur
 * les deux premiers, et le second relit ce que le premier a rendu.
 */
@Injectable()
export class CustomerReturnIntake {
  constructor(
    private readonly sales: OrderLineSaleRepository,
    private readonly returns: CustomerReturnRepository,
    private readonly locations: StockLocationRepository,
    private readonly sources: SellingSourcesReader,
    private readonly quarantines: WarehouseQuarantines,
    private readonly movements: SourceMovementsReader,
    private readonly values: StockValues,
    private readonly numbering: StockDocumentNumbering,
    private readonly postings: StockPostings,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async take(payload: CustomerReturnPayload, by: string): Promise<CustomerReturn> {
    const { orderLineRef, pieces } = payload;
    const left = await this.sales.load(orderLineRef);
    if (left === null) {
      throw new OrderLineNotSoldError(orderLineRef);
    }
    const warehouse = await requireLocation(this.locations, payload.warehouseId);
    if (warehouse.kind !== "warehouse") {
      throw new CustomerReturnPlaceError(warehouse.name);
    }
    await this.values.lockMany(left.skus);
    const sale = (await this.sales.hold(orderLineRef)) ?? left;
    const sold = await this.soldValues(sale);
    const damaged = pieces.some(({ verdict }) => verdict === "damaged");
    const at = this.clock.now();
    const draft = {
      ...{ id: this.ids.next(), sale, warehouseId: warehouse.id, pieces, by, at },
      places: await this.placesOf(warehouse, sale, payload.binId, damaged),
    };
    const year = Number(instantToLocal(at).day.slice(0, 4));
    const sequence = await this.numbering.next("customer_return", year);
    const reference = stockDocumentReference("customer_return", year, sequence);
    const received = CustomerReturn.receive({ ...draft, reference });
    const entries = returnPosting(received.lines, (sku) => soldOf(sold, orderLineRef, sku));
    if (entries.length > 0) {
      await this.postings.post({ type: CUSTOMER_RETURN_SOURCE_TYPE, id: received.id }, entries);
    }
    await this.sales.save(sale);
    await this.returns.add(received);
    return received;
  }

  /** Ce que chaque article avait emporté, relu au registre, et ce qui en était déjà rentré. */
  private async soldValues(sale: OrderLineSale): Promise<ReadonlyMap<string, SoldValue>> {
    const written = await this.movements.of({
      type: ORDER_LINE_SOURCE_TYPE,
      id: sale.orderLineRef,
    });
    return new Map(
      sale.items.map(({ sku, quantity, returned }) => [
        sku,
        {
          ...{ quantity, returned },
          valueMillicents: written
            .filter((leg) => leg.itemRef === sku)
            .reduce((sum, leg) => sum - leg.valueMillicents, 0n),
        },
      ]),
    );
  }

  /**
   * Une pièce remise en vente rentre au stock du canal qui l'avait vendue :
   * l'en-ligne de cet entrepôt pour le web, l'entrepôt pour une boutique, ou
   * s'il n'héberge pas d'en-ligne.
   */
  private async placesOf(
    warehouse: StockLocation,
    sale: OrderLineSale,
    binId: string | null,
    damaged: boolean,
  ): Promise<ReturnPlaces> {
    const seller = await requireLocation(this.locations, sale.locationId);
    const online =
      seller.kind === "online" ? await this.sources.onlineHostedBy(warehouse.id) : null;
    const founding = warehouse.bins.find((bin) => bin.founding)?.id ?? "";
    return {
      restocked: { locationId: online?.id ?? warehouse.id, binId: binId ?? founding },
      damaged: damaged ? await this.quarantineOf(warehouse) : null,
    };
  }

  private async quarantineOf(warehouse: StockLocation): Promise<StockPlace> {
    const found = await this.quarantines.activeOf(warehouse.id);
    const [only] = found;
    if (only === undefined || found.length > 1) {
      throw new QuarantineNotSingleError(
        warehouse.name,
        found.map(({ name }) => name),
      );
    }
    return only.place;
  }
}

function soldOf(
  sold: ReadonlyMap<string, SoldValue>,
  orderLineRef: string,
  sku: string,
): SoldValue {
  const value = sold.get(sku);
  if (value === undefined) {
    throw new NotSoldWithOrderLineError(orderLineRef, sku);
  }
  return value;
}
