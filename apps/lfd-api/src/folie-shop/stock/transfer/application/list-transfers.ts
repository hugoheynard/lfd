import { instantToLocal } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { isLate, type TransferStatus } from "../domain/entities/transfer-state.js";
import { TransferReader } from "../domain/ports/transfer.reader.js";
import type { TransferSummaryView } from "./transfer-view.js";

export class ListTransfersQuery {
  constructor(readonly statuses: readonly TransferStatus[]) {}
}

/** Les transferts de ces états ; chacun dit s'il est en retard, lu sur l'horloge. */
@QueryHandler(ListTransfersQuery)
export class ListTransfersHandler implements IQueryHandler<
  ListTransfersQuery,
  readonly TransferSummaryView[]
> {
  constructor(
    private readonly transfers: TransferReader,
    private readonly clock: Clock,
  ) {}

  async execute({ statuses }: ListTransfersQuery): Promise<readonly TransferSummaryView[]> {
    const today = instantToLocal(this.clock.now()).day;
    const records = await this.transfers.list(statuses);
    return records.map((record) => ({ ...record, late: isLate(record, today) }));
  }
}
