import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { SourceMovementsReader } from "../../ledger/domain/ports/source-movements.reader.js";
import { StockValueReader } from "../../ledger/domain/ports/stock-value.reader.js";
import { WriteOffNotFoundError } from "../domain/errors/write-off-errors.js";
import { WriteOffReader } from "../domain/ports/write-off.reader.js";
import { WRITE_OFF_SOURCE_TYPE } from "../domain/write-off-facts.js";
import { writeOffValueView, type WriteOffValueView } from "./write-off-value-view.js";

export class GetWriteOffValueQuery {
  constructor(readonly writeOffId: string) {}
}

/** Une perte et sa valeur, pour qui l'approuve. */
@QueryHandler(GetWriteOffValueQuery)
export class GetWriteOffValueHandler implements IQueryHandler<
  GetWriteOffValueQuery,
  WriteOffValueView
> {
  constructor(
    private readonly writeOffs: WriteOffReader,
    private readonly values: StockValueReader,
    private readonly movements: SourceMovementsReader,
  ) {}

  async execute({ writeOffId }: GetWriteOffValueQuery): Promise<WriteOffValueView> {
    const detail = await this.writeOffs.one(writeOffId);
    if (detail === null) {
      throw new WriteOffNotFoundError(writeOffId);
    }
    const skus = [...new Set(detail.lines.map((line) => line.sku))];
    const [values, posted] = await Promise.all([
      this.values.valuesOf(skus),
      this.movements.of({ type: WRITE_OFF_SOURCE_TYPE, id: writeOffId }),
    ]);
    return writeOffValueView(detail, values, posted);
  }
}
