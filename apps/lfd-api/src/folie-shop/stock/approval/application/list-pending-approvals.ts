import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { countValueView, type CountValueView } from "../../count/application/count-view.js";
import { StockCountReader } from "../../count/domain/ports/stock-count.reader.js";
import { StockValueReader } from "../../ledger/domain/ports/stock-value.reader.js";
import {
  writeOffValueView,
  type WriteOffValueView,
} from "../../write-off/application/write-off-value-view.js";
import { WriteOffReader } from "../../write-off/domain/ports/write-off.reader.js";

/** Au plus autant de pertes en attente dans la liste. */
const LIST_LIMIT = 200;

export class ListPendingApprovalsQuery {}

/** Ce qui attend une autre personne, avec sa valeur au coût moyen du moment. */
export interface PendingApprovalsView {
  readonly counts: readonly CountValueView[];
  readonly writeOffs: readonly WriteOffValueView[];
}

/**
 * **À approuver** (`plan-stock.md`, § 5.8) : les inventaires et les pertes
 * au-dessus du seuil. Une lecture à part, parce que qui répond de la valeur
 * du stock n'a pas forcément le droit de le compter.
 */
@QueryHandler(ListPendingApprovalsQuery)
export class ListPendingApprovalsHandler implements IQueryHandler<
  ListPendingApprovalsQuery,
  PendingApprovalsView
> {
  constructor(
    private readonly counts: StockCountReader,
    private readonly writeOffs: WriteOffReader,
    private readonly values: StockValueReader,
  ) {}

  async execute(): Promise<PendingApprovalsView> {
    const [counts, writeOffs] = await Promise.all([
      this.counts.pendingApproval(),
      this.writeOffs.list(["pending_approval"], LIST_LIMIT),
    ]);
    const skus = [
      ...counts.flatMap((count) => count.state.lines.map((line) => line.sku)),
      ...writeOffs.flatMap((writeOff) => writeOff.lines.map((line) => line.sku)),
    ];
    const values = await this.values.valuesOf([...new Set(skus)]);
    return {
      counts: counts.map((count) => countValueView(count, values, [])),
      writeOffs: writeOffs.map((writeOff) => writeOffValueView(writeOff, values, [])),
    };
  }
}
