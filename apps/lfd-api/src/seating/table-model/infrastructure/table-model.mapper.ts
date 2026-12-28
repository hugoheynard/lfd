import type { SeatingTableModel as TableModelRow } from "../../../platform/database/client/client.js";
import { readTableArrangement, readTableShape } from "../../shared/infrastructure/table-shape.js";
import type { TableModelSnapshot } from "../domain/entities/table-model.js";

export function toTableModelSnapshot(row: TableModelRow): TableModelSnapshot {
  const { placeType, placeId, shape, arrangement, ...rest } = row;
  return {
    ...rest,
    place: { type: placeType, id: placeId },
    shape: readTableShape(shape, "seating.table_model.shape"),
    arrangement: readTableArrangement(arrangement, "seating.table_model.arrangement"),
  };
}
