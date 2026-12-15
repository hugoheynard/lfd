import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { DeparturePlacesReader } from "../../../stock/channels/index.js";
import type {
  ReturnLineKey,
  SupplierReturnReason,
} from "../domain/entities/supplier-return-state.js";
import { SupplierReturnRepository } from "../domain/ports/supplier-return.repository.js";
import { SUPPLIER_RETURN_FACTS } from "../domain/supplier-return-facts.js";
import { mutateReturn } from "./supplier-return-support.js";

export interface SetReturnLinePayload extends ReturnLineKey {
  readonly pieces: number;
  readonly reason: SupplierReturnReason;
}

export class SetSupplierReturnLineCommand {
  constructor(
    readonly returnId: string,
    readonly payload: SetReturnLinePayload,
  ) {}
}

/**
 * Pose ce qui repart d'une adresse (`plan-stock.md`, § 4.8). L'adresse se
 * vérifie ici ; le nombre de pièces libres, à l'expédition : un brouillon ne
 * réserve rien.
 */
@CommandHandler(SetSupplierReturnLineCommand)
export class SetSupplierReturnLineHandler implements ICommandHandler<
  SetSupplierReturnLineCommand,
  void
> {
  constructor(
    private readonly returns: SupplierReturnRepository,
    private readonly places: DeparturePlacesReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute({ returnId, payload }: SetSupplierReturnLineCommand): Promise<void> {
    const { sku, pieces, reason, locationId, binId } = payload;
    return mutateReturn(
      { returns: this.returns, journal: this.journal, uow: this.uow },
      returnId,
      SUPPLIER_RETURN_FACTS.lineSet,
      async (supplierReturn) => {
        const place = await this.places.placeOf(locationId, binId);
        return supplierReturn.setLine({ sku, pieces, reason }, place)
          ? { sku: sku.trim(), pieces, reason, location: place.locationName, bin: place.binCode }
          : null;
      },
    );
  }
}
