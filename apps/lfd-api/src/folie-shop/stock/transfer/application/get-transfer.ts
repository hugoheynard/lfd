import { instantToLocal } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { TransferNotFoundError } from "../domain/errors/transfer-errors.js";
import { TransferReader } from "../domain/ports/transfer.reader.js";
import { transferView, type TransferView } from "./transfer-view.js";

export class GetTransferQuery {
  constructor(readonly transferId: string) {}
}

/** Un transfert : ce qui est demandé, pris, compté, et ce qui reste à traiter. */
@QueryHandler(GetTransferQuery)
export class GetTransferHandler implements IQueryHandler<GetTransferQuery, TransferView> {
  constructor(
    private readonly transfers: TransferReader,
    private readonly clock: Clock,
  ) {}

  async execute({ transferId }: GetTransferQuery): Promise<TransferView> {
    const detail = await this.transfers.one(transferId);
    if (detail === null) {
      throw new TransferNotFoundError(transferId);
    }
    return transferView(detail, instantToLocal(this.clock.now()).day);
  }
}
