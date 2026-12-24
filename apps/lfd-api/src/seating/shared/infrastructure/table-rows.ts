import { CorruptedRecordError, isJsonRecord } from "../../../platform/database/json-columns.js";
import type { TableLayout } from "../domain/table-layout.js";
import {
  readModelId,
  readSeatNumbers,
  readTableArrangement,
  readTableSections,
  readTableShape,
} from "./table-shape.js";

/** Des tables relues de leur colonne JSON. */
export function readTables(value: unknown, field: string): readonly TableLayout[] {
  if (!Array.isArray(value)) {
    throw new CorruptedRecordError(field);
  }
  return value.map((row: unknown) => readTable(row, field));
}

function readTable(value: unknown, field: string): TableLayout {
  if (!isJsonRecord(value)) {
    throw new CorruptedRecordError(field);
  }
  const read = (key: string): number => {
    const found = value[key];
    if (typeof found !== "number") {
      throw new CorruptedRecordError(field);
    }
    return found;
  };
  return {
    number: read("number"),
    shape: readTableShape(value["shape"], field),
    xCm: read("xCm"),
    yCm: read("yCm"),
    widthCm: read("widthCm"),
    lengthCm: read("lengthCm"),
    rotationDeg: read("rotationDeg"),
    seats: read("seats"),
    arrangement: readTableArrangement(value["arrangement"], field),
    sections: readTableSections(value["sections"], field),
    closedSeats: readSeatNumbers(value["closedSeats"], field),
    modelId: readModelId(value["modelId"], field),
  };
}

/** Les mêmes, prêtes à écrire dans une colonne JSON. */
export function writeTables(tables: readonly TableLayout[]) {
  return tables.map((table) => ({
    ...table,
    sections: table.sections.map((seats) => [...seats]),
    closedSeats: [...table.closedSeats],
  }));
}
