import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { WriteOffNotFoundError } from "../domain/errors/write-off-errors.js";
import { WriteOffReader, type WriteOffDetail } from "../domain/ports/write-off.reader.js";

export class GetWriteOffQuery {
  constructor(readonly writeOffId: string) {}
}

@QueryHandler(GetWriteOffQuery)
export class GetWriteOffHandler implements IQueryHandler<GetWriteOffQuery, WriteOffDetail> {
  constructor(private readonly writeOffs: WriteOffReader) {}

  async execute({ writeOffId }: GetWriteOffQuery): Promise<WriteOffDetail> {
    const detail = await this.writeOffs.one(writeOffId);
    if (detail === null) {
      throw new WriteOffNotFoundError(writeOffId);
    }
    return detail;
  }
}
