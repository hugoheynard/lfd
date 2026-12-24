import type { SeatingRoom as RoomRow } from "../../../platform/database/client/client.js";
import { readBlocks, readDoors, readPartitions } from "../../shared/infrastructure/table-shape.js";
import type { RoomSnapshot } from "../domain/entities/seating-room.js";

export function toRoomSnapshot(row: RoomRow): RoomSnapshot {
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
    archivedAt: row.archivedAt,
    version: row.version,
  };
}

/** Les colonnes qu'un geste réécrit ; l'identité et le lieu ne changent jamais. */
export function toRoomColumns(room: RoomSnapshot) {
  const { name, maxAttendance, widthCm, lengthCm, doors, partitions, blocks, archivedAt, version } =
    room;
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
    archivedAt,
    version,
  };
}
