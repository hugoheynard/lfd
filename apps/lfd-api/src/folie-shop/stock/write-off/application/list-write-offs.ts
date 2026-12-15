import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { WriteOffStatus } from "../domain/entities/write-off.js";
import { WriteOffReader, type WriteOffDetail } from "../domain/ports/write-off.reader.js";

/** Au plus autant de pertes dans une liste : les plus récentes. */
const LIST_LIMIT = 200;

export class ListWriteOffsQuery {
  constructor(readonly statuses: readonly WriteOffStatus[]) {}
}

@QueryHandler(ListWriteOffsQuery)
export class ListWriteOffsHandler implements IQueryHandler<
  ListWriteOffsQuery,
  readonly WriteOffDetail[]
> {
  constructor(private readonly writeOffs: WriteOffReader) {}

  execute({ statuses }: ListWriteOffsQuery): Promise<readonly WriteOffDetail[]> {
    return this.writeOffs.list(statuses, LIST_LIMIT);
  }
}
