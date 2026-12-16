import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type WithLabelled,
} from "../../../catalogue/channels/index.js";
import { WriteOffNotFoundError } from "../domain/errors/write-off-errors.js";
import { WriteOffReader, type WriteOffDetail } from "../domain/ports/write-off.reader.js";

export class GetWriteOffQuery {
  constructor(readonly writeOffId: string) {}
}

/** WriteOffDetail, chaque article nommé. */
export type NamedWriteOffDetail = WithLabelled<WriteOffDetail, "lines">;

@QueryHandler(GetWriteOffQuery)
export class GetWriteOffHandler implements IQueryHandler<GetWriteOffQuery, NamedWriteOffDetail> {
  constructor(
    private readonly writeOffs: WriteOffReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ writeOffId }: GetWriteOffQuery): Promise<NamedWriteOffDetail> {
    const detail = await this.writeOffs.one(writeOffId);
    if (detail === null) {
      throw new WriteOffNotFoundError(writeOffId);
    }
    const label = await articleLabeller(this.catalogue, detail.lines);
    return { ...detail, lines: detail.lines.map(label) };
  }
}
