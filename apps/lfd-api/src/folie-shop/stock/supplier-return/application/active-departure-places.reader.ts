import { Injectable } from "@nestjs/common";

import {
  DeparturePlacesReader,
  type DeparturePlace,
} from "../../channels/departure-places.reader.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { TransitReturnError } from "../domain/supplier-return-errors.js";

/** L'emplacement répond lui-même : en service, et tient-il cette adresse ? */
@Injectable()
export class ActiveDeparturePlacesReader extends DeparturePlacesReader {
  constructor(private readonly locations: StockLocationRepository) {
    super();
  }

  /**
   * @throws {StockLocationNotFoundError | StockLocationNotActiveError | StockBinNotFoundError}
   * @throws {TransitReturnError} des pièces en route n'ont pas d'étagère d'où partir.
   */
  async placeOf(locationId: string, binId: string): Promise<DeparturePlace> {
    const location = await requireLocation(this.locations, locationId);
    if (location.kind === "transit") {
      throw new TransitReturnError(location.name);
    }
    const host =
      location.hostedInId === null
        ? null
        : await requireLocation(this.locations, location.hostedInId);
    location.assertHolds(binId, host);
    const bins = [...location.bins, ...(host?.bins ?? [])];
    return {
      locationId: location.id,
      locationName: location.name,
      binId,
      binCode: bins.find((bin) => bin.id === binId)?.code ?? binId,
    };
  }
}
