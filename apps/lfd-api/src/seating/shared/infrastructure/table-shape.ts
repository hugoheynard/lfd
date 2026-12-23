import { CorruptedRecordError } from "../../../platform/database/json-columns.js";
import type { TableArrangement, TableSections, TableShape } from "../domain/table-layout.js";

export function readTableShape(value: unknown, field: string): TableShape {
  if (value === "round" || value === "rectangle") {
    return value;
  }
  throw new CorruptedRecordError(field);
}

export function readTableArrangement(value: unknown, field: string): TableArrangement {
  if (value === "around" || value === "facing") {
    return value;
  }
  throw new CorruptedRecordError(field);
}

export function readTableSections(value: unknown, field: string): TableSections {
  if (!Array.isArray(value)) {
    throw new CorruptedRecordError(field);
  }
  return value.map((part: unknown) => readSeatNumbers(part, field));
}

export function readSeatNumbers(value: unknown, field: string): readonly number[] {
  if (!Array.isArray(value) || !value.every((seat) => typeof seat === "number")) {
    throw new CorruptedRecordError(field);
  }
  return value;
}

export function readModelId(value: unknown, field: string): string | null {
  if (value === null || typeof value === "string") {
    return value;
  }
  throw new CorruptedRecordError(field);
}
