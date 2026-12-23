import { CorruptedRecordError, isJsonRecord } from "../../../platform/database/json-columns.js";
import {
  BLOCK_KINDS,
  BLOCK_TEXTURES,
  type Block,
  type BlockArm,
  type OutlineNode,
} from "../domain/blocks.js";
import { WALLS, type Door } from "../domain/doors.js";
import type { Partition } from "../domain/partitions.js";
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
  return recordsOf(value, field).map(({ name, wall, atCm, widthCm, flipped, emergency }) => {
    const known = typeof wall === "number" ? wall : WALLS.find((one) => one === wall);
    if (
      typeof name !== "string" ||
      known === undefined ||
      typeof atCm !== "number" ||
      typeof widthCm !== "number"
    ) {
      throw new CorruptedRecordError(field);
    }
    // Absents d'une porte écrite sans eux : elle s'ouvre vers l'intérieur, et n'est pas de secours.
    return {
      name,
      wall: known,
      atCm,
      widthCm,
      flipped: flipped === true,
      emergency: emergency === true,
    };
  });
}

/** Les cloisons d'un espace ou d'un plan, relues de leur colonne. */
export function readPartitions(value: unknown, field: string): readonly Partition[] {
  return recordsOf(value, field).map(({ number, startXCm, startYCm, endXCm, endYCm }) => {
    if (
      typeof number !== "number" ||
      typeof startXCm !== "number" ||
      typeof startYCm !== "number" ||
      typeof endXCm !== "number" ||
      typeof endYCm !== "number"
    ) {
      throw new CorruptedRecordError(field);
    }
    return { number, startXCm, startYCm, endXCm, endYCm };
  });
}

/** Bars, meubles et zones d'un espace ou d'un plan, relus de leur colonne. */
export function readBlocks(value: unknown, field: string): readonly Block[] {
  return recordsOf(value, field).map((row) => {
    const kind = BLOCK_KINDS.find((one) => one === row["kind"]);
    const texture = BLOCK_TEXTURES.find((one) => one === row["texture"]);
    const { name } = row;
    const read = (key: string): number => {
      const found = row[key];
      if (typeof found !== "number") {
        throw new CorruptedRecordError(field);
      }
      return found;
    };
    if (kind === undefined || texture === undefined || typeof name !== "string") {
      throw new CorruptedRecordError(field);
    }
    return {
      number: read("number"),
      kind,
      name,
      xCm: read("xCm"),
      yCm: read("yCm"),
      widthCm: read("widthCm"),
      lengthCm: read("lengthCm"),
      rotationDeg: read("rotationDeg"),
      leftArm: readArm(row["leftArm"], field),
      rightArm: readArm(row["rightArm"], field),
      texture,
      outline: readOutline(row["outline"], field),
    };
  });
}

function readOutline(value: unknown, field: string): readonly OutlineNode[] {
  // Absent d'un bloc écrit sans lui : sa forme est celle de ses branches.
  if (value === undefined) {
    return [];
  }
  return recordsOf(value, field).map(({ xCm, yCm, inXCm, inYCm, outXCm, outYCm }) => {
    if (
      typeof xCm !== "number" ||
      typeof yCm !== "number" ||
      typeof inXCm !== "number" ||
      typeof inYCm !== "number" ||
      typeof outXCm !== "number" ||
      typeof outYCm !== "number"
    ) {
      throw new CorruptedRecordError(field);
    }
    return { xCm, yCm, inXCm, inYCm, outXCm, outYCm };
  });
}

function readArm(value: unknown, field: string): BlockArm | null {
  // Absent d'un rectangle écrit sans lui.
  if (value === null || value === undefined) {
    return null;
  }
  const { lengthCm, angleDeg, radiusCm } = isJsonRecord(value) ? value : {};
  if (
    typeof lengthCm !== "number" ||
    typeof angleDeg !== "number" ||
    typeof radiusCm !== "number"
  ) {
    throw new CorruptedRecordError(field);
  }
  return { lengthCm, angleDeg, radiusCm };
}

function recordsOf(value: unknown, field: string): readonly Readonly<Record<string, unknown>>[] {
  if (!Array.isArray(value) || !value.every(isJsonRecord)) {
    throw new CorruptedRecordError(field);
  }
  return value;
}
