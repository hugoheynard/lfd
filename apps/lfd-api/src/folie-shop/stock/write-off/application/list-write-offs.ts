import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { articleLabeller, VariantClassificationReader } from "../../../catalogue/channels/index.js";
import type { WriteOffStatus } from "../domain/entities/write-off.js";
import { WriteOffReader } from "../domain/ports/write-off.reader.js";
import type { NamedWriteOffDetail } from "./get-write-off.js";

/** Au plus autant de pertes dans une liste : les plus récentes. */
const LIST_LIMIT = 200;

export class ListWriteOffsQuery {
  constructor(readonly statuses: readonly WriteOffStatus[]) {}
}

@QueryHandler(ListWriteOffsQuery)
export class ListWriteOffsHandler implements IQueryHandler<
  ListWriteOffsQuery,
  readonly NamedWriteOffDetail[]
> {
  constructor(
    private readonly writeOffs: WriteOffReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ statuses }: ListWriteOffsQuery): Promise<readonly NamedWriteOffDetail[]> {
    const found = await this.writeOffs.list(statuses, LIST_LIMIT);
    const label = await articleLabeller(
      this.catalogue,
      found.flatMap(({ lines }) => lines),
    );
    return found.map((detail) => ({ ...detail, lines: detail.lines.map(label) }));
  }
}
