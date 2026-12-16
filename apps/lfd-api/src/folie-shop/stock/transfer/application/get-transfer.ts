import { instantToLocal } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type WithLabelled,
} from "../../../catalogue/channels/index.js";
import { Clock } from "../../../../platform/time/clock.js";
import { TransferNotFoundError } from "../domain/errors/transfer-errors.js";
import { TransferReader } from "../domain/ports/transfer.reader.js";
import { transferView, type TransferView } from "./transfer-view.js";

export class GetTransferQuery {
  constructor(readonly transferId: string) {}
}

/** TransferView, chaque article nommé. */
export type NamedTransferView = WithLabelled<TransferView, "lines" | "unexpected">;

/** Un transfert : ce qui est demandé, pris, compté, et ce qui reste à traiter. */
@QueryHandler(GetTransferQuery)
export class GetTransferHandler implements IQueryHandler<GetTransferQuery, NamedTransferView> {
  constructor(
    private readonly transfers: TransferReader,
    private readonly clock: Clock,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ transferId }: GetTransferQuery): Promise<NamedTransferView> {
    const detail = await this.transfers.one(transferId);
    if (detail === null) {
      throw new TransferNotFoundError(transferId);
    }
    const view = transferView(detail, instantToLocal(this.clock.now()).day);
    const label = await articleLabeller(this.catalogue, [...view.lines, ...view.unexpected]);
    return { ...view, lines: view.lines.map(label), unexpected: view.unexpected.map(label) };
  }
}
