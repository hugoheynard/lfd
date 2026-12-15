import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { BinStockReader } from "../../availability/domain/ports/bin-stock.reader.js";
import { pickedOf } from "../domain/entities/transfer-state.js";
import { TransferNotFoundError } from "../domain/errors/transfer-errors.js";
import { PendingPicksReader } from "../domain/ports/pending-picks.reader.js";
import { TransferReader } from "../domain/ports/transfer.reader.js";
import { pickingStops, type PickingStop } from "../domain/services/picking-list.js";

export class GetPickingListQuery {
  constructor(readonly transferId: string) {}
}

/** La liste de préparation, par adresse, et ce que les adresses ne suffisent pas à couvrir. */
export interface PickingListView {
  readonly transferId: string;
  readonly reference: string;
  readonly stops: readonly PickingStop[];
  /** Des pièces demandées que la proposition n'a trouvées à aucune adresse. */
  readonly missing: readonly { readonly sku: string; readonly quantity: number }[];
}

@QueryHandler(GetPickingListQuery)
export class GetPickingListHandler implements IQueryHandler<GetPickingListQuery, PickingListView> {
  constructor(
    private readonly transfers: TransferReader,
    private readonly stock: BinStockReader,
    private readonly pending: PendingPicksReader,
  ) {}

  async execute({ transferId }: GetPickingListQuery): Promise<PickingListView> {
    const detail = await this.transfers.one(transferId);
    if (detail === null) {
      throw new TransferNotFoundError(transferId);
    }
    const { state } = detail;
    const [stock, pending] = await Promise.all([
      this.stock.placed({
        locationIds: [state.originId],
        skus: state.lines.map((line) => line.sku),
      }),
      this.pending.pendingAt(state.originId, state.id),
    ]);
    const stops = pickingStops(state, stock, pending);
    const missing = state.lines
      .map(({ sku, quantity }) => ({
        sku,
        quantity:
          quantity -
          pickedOf(state, sku) -
          stops.filter((stop) => stop.sku === sku).reduce((sum, stop) => sum + stop.toPick, 0),
      }))
      .filter((line) => line.quantity > 0);
    return { transferId: state.id, reference: state.reference, stops, missing };
  }
}
