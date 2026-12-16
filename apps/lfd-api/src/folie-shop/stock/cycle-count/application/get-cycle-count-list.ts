import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type Labelled,
} from "../../../catalogue/channels/index.js";
import type { StockLocation } from "../../location/domain/entities/stock-location.js";
import type { DueItem } from "../domain/services/due-items.js";
import { CycleCountBoard } from "./cycle-count-board.js";

export class GetCycleCountListQuery {
  constructor(
    readonly warehouseId: string,
    readonly limit: number,
  ) {}
}

/** Un article à compter ; `doubt` dit l'étagère trouvée vide, par son code. */
export interface CycleCountLine extends Omit<DueItem, "doubt"> {
  readonly doubt: {
    readonly binId: string;
    readonly binCode: string;
    readonly raisedAt: Date;
  } | null;
}

export interface CycleCountListView {
  readonly warehouse: { readonly id: string; readonly name: string };
  /** Tout ce qui est à compter, la liste du jour comprise. */
  readonly dueCount: number;
  readonly lines: readonly Labelled<CycleCountLine>[];
}

/** **La liste du jour** d'un entrepôt (`plan-stock.md`, § 10.4) : le plus pressé, jusqu'à `limit`. */
@QueryHandler(GetCycleCountListQuery)
export class GetCycleCountListHandler implements IQueryHandler<
  GetCycleCountListQuery,
  CycleCountListView
> {
  constructor(
    private readonly board: CycleCountBoard,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ warehouseId, limit }: GetCycleCountListQuery): Promise<CycleCountListView> {
    const { warehouse, items } = await this.board.of(warehouseId);
    const today = items.slice(0, limit).map((item) => lineOf(item, warehouse));
    const label = await articleLabeller(this.catalogue, today);
    return {
      warehouse: { id: warehouse.id, name: warehouse.name },
      dueCount: items.length,
      lines: today.map(label),
    };
  }
}

function lineOf({ doubt, ...item }: DueItem, warehouse: StockLocation): CycleCountLine {
  if (doubt === null) {
    return { ...item, doubt };
  }
  const bin = warehouse.bins.find(({ id }) => id === doubt.binId);
  return { ...item, doubt: { ...doubt, binCode: bin?.code ?? doubt.binId } };
}
