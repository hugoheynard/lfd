import type { SeatingRoom as RoomRow } from "../../../platform/database/client/client.js";
import { CorruptedRecordError, isJsonRecord } from "../../../platform/database/json-columns.js";
import type { TableLayout } from "../../shared/domain/table-layout.js";
import {
  readBlocks,
  readDoors,
  readModelId,
  readPartitions,
  readSeatNumbers,
  readTableArrangement,
  readTableSections,
  readTableShape,
} from "../../shared/infrastructure/table-shape.js";
import type { RoomSnapshot } from "../domain/entities/seating-room.js";

const FIELD = "seating.room.tables";

export function toRoomSnapshot(row: RoomRow): RoomSnapshot {
  if (!Array.isArray(row.tables)) {
    throw new CorruptedRecordError(FIELD);
  }
  return {
    id: row.id,
    place: { type: row.placeType, id: row.placeId },
    name: row.name,
    maxAttendance: row.maxAttendance,
    widthCm: row.widthCm,
    lengthCm: row.lengthCm,
    doors: readDoors(row.doors, "seating.room.doors"),
    partitions: readPartitions(row.partitions, "seating.room.partitions"),
    blocks: readBlocks(row.blocks, "seating.room.blocks"),
    tables: row.tables.map(toTable),
    archivedAt: row.archivedAt,
    version: row.version,
  };
}

function toTable(value: unknown): TableLayout {
  if (!isJsonRecord(value)) {
    throw new CorruptedRecordError(FIELD);
  }
  const read = (key: string): number => {
    const found = value[key];
    if (typeof found !== "number") {
      throw new CorruptedRecordError(FIELD);
    }
    return found;
  };
  return {
    number: read("number"),
    shape: readTableShape(value["shape"], FIELD),
    xCm: read("xCm"),
    yCm: read("yCm"),
    widthCm: read("widthCm"),
    lengthCm: read("lengthCm"),
    rotationDeg: read("rotationDeg"),
    seats: read("seats"),
    arrangement: readTableArrangement(value["arrangement"], FIELD),
    sections: readTableSections(value["sections"], FIELD),
    closedSeats: readSeatNumbers(value["closedSeats"], FIELD),
    modelId: readModelId(value["modelId"], FIELD),
  };
}

/** Les colonnes qu'un geste réécrit ; l'identité et le lieu ne changent jamais. */
export function toRoomColumns(room: RoomSnapshot) {
  const {
    name,
    maxAttendance,
    widthCm,
    lengthCm,
    doors,
    partitions,
    blocks,
    tables,
    archivedAt,
    version,
  } = room;
  return {
    name,
    maxAttendance,
    widthCm,
    lengthCm,
    doors: doors.map((door) => ({ ...door })),
    partitions: partitions.map((partition) => ({ ...partition })),
    blocks: blocks.map((block) => ({
      ...block,
      leftArm: block.leftArm === null ? null : { ...block.leftArm },
      rightArm: block.rightArm === null ? null : { ...block.rightArm },
      outline: block.outline.map((node) => ({ ...node })),
    })),
    tables: tables.map((table) => ({
      ...table,
      sections: table.sections.map((seats) => [...seats]),
      closedSeats: [...table.closedSeats],
    })),
    archivedAt,
    version,
  };
}
