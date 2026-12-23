import { CorruptedRecordError } from "../../../platform/database/json-columns.js";
import type { TableShape } from "../domain/table-layout.js";

export function readTableShape(value: unknown, field: string): TableShape {
  if (value === "round" || value === "rectangle") {
    return value;
  }
  throw new CorruptedRecordError(field);
}
