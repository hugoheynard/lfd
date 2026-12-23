import { CorruptedRecordError, isJsonRecord } from "../../../platform/database/json-columns.js";
import { WALLS, type Door } from "../domain/doors.js";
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

/** Les portes d'un espace ou d'un plan, relues de leur colonne. */
export function readDoors(value: unknown, field: string): readonly Door[] {
  if (!Array.isArray(value)) {
    throw new CorruptedRecordError(field);
  }
  return value.map((door: unknown) => {
    const { name, wall, atCm, widthCm } = isJsonRecord(door) ? door : {};
    const known = WALLS.find((one) => one === wall);
    if (
      typeof name !== "string" ||
      known === undefined ||
      typeof atCm !== "number" ||
      typeof widthCm !== "number"
    ) {
      throw new CorruptedRecordError(field);
    }
    return { name, wall: known, atCm, widthCm };
  });
}
