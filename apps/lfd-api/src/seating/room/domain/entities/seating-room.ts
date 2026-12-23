import type { SeatingRef } from "../../../channels/subjects/index.js";
import { checkedBlocks, sameBlocks } from "../../../shared/domain/blocks.js";
import { checkedDoors, sameDoors, type DecoratedFloor } from "../../../shared/domain/doors.js";
import { checkedPartitions, samePartitions } from "../../../shared/domain/partitions.js";
import { StaleSeatingVersionError } from "../../../shared/domain/layout-errors.js";
import {
  assertTableSet,
  checkedFloor,
  checkedTable,
  sameLayout,
  type TableLayout,
} from "../../../shared/domain/table-layout.js";
import {
  ArchivedRoomError,
  InvalidRoomAttendanceError,
  InvalidRoomNameError,
} from "../errors/room-errors.js";

export interface RoomDrawing extends DecoratedFloor {
  readonly name: string;
  /** Combien de personnes y tiennent en même temps ; `null` : pas encore dit. */
  readonly maxAttendance: number | null;
  readonly tables: readonly TableLayout[];
}

export interface RoomSnapshot extends RoomDrawing {
  readonly id: string;
  readonly place: SeatingRef;
  /** `null` : en service. */
  readonly archivedAt: Date | null;
  readonly version: number;
}

const MAX_NAME = 120;

function checked(drawing: RoomDrawing): RoomDrawing {
  const name = drawing.name.trim();
  if (name === "" || name.length > MAX_NAME) {
    throw new InvalidRoomNameError(MAX_NAME);
  }
  const { maxAttendance } = drawing;
  if (maxAttendance !== null && (!Number.isSafeInteger(maxAttendance) || maxAttendance < 1)) {
    throw new InvalidRoomAttendanceError();
  }
  const floor = checkedFloor(drawing);
  const partitions = checkedPartitions(drawing.partitions, floor);
  const blocks = checkedBlocks(drawing.blocks, floor);
  const doors = checkedDoors(drawing.doors, floor, partitions);
  assertTableSet(drawing.tables);
  const tables = drawing.tables
    .map((table) => checkedTable(table, floor))
    .sort((a, b) => a.number - b.number);
  return { name, maxAttendance, ...floor, partitions, blocks, doors, tables };
}

/**
 * **Une salle**, d'un seul lieu et pour toujours. Elle sert de modèle : un plan
 * en prend une copie, donc la corriger ne bouge aucune soirée déjà ouverte.
 */
export class SeatingRoom {
  private constructor(
    readonly id: string,
    readonly place: SeatingRef,
    private current: RoomDrawing,
    private archivedAt: Date | null,
    private version: number,
  ) {}

  static draw(identity: { id: string; place: SeatingRef }, drawing: RoomDrawing): SeatingRoom {
    return new SeatingRoom(identity.id, identity.place, checked(drawing), null, 1);
  }

  static rehydrate(row: RoomSnapshot): SeatingRoom {
    return new SeatingRoom(row.id, row.place, checked(row), row.archivedAt, row.version);
  }

  get drawing(): RoomDrawing {
    return this.current;
  }

  /**
   * Le dessin qu'un plan copie.
   *
   * @throws {ArchivedRoomError} une salle retirée du choix n'ouvre plus de plan.
   */
  drawingToCopy(): RoomDrawing {
    this.refuseIfArchived();
    return this.current;
  }

  /** `false` : elle disait déjà cela. */
  correct(drawing: RoomDrawing, seenVersion: number): boolean {
    const next = checked(drawing);
    if (sameDrawing(this.current, next)) {
      return false;
    }
    this.assertSeen(seenVersion);
    this.refuseIfArchived();
    this.current = next;
    this.version += 1;
    return true;
  }

  /** `false` : déjà archivée. */
  archive(at: Date, seenVersion: number): boolean {
    if (this.archivedAt !== null) {
      return false;
    }
    this.assertSeen(seenVersion);
    this.archivedAt = at;
    this.version += 1;
    return true;
  }

  /** `false` : déjà en service. */
  restoreToService(seenVersion: number): boolean {
    if (this.archivedAt === null) {
      return false;
    }
    this.assertSeen(seenVersion);
    this.archivedAt = null;
    this.version += 1;
    return true;
  }

  toPersistence(): RoomSnapshot {
    return {
      id: this.id,
      place: this.place,
      ...this.current,
      archivedAt: this.archivedAt,
      version: this.version,
    };
  }

  private assertSeen(seenVersion: number): void {
    if (this.version !== seenVersion) {
      throw new StaleSeatingVersionError(this.current.name);
    }
  }

  private refuseIfArchived(): void {
    if (this.archivedAt !== null) {
      throw new ArchivedRoomError(this.current.name);
    }
  }
}

function sameDrawing(a: RoomDrawing, b: RoomDrawing): boolean {
  return (
    a.name === b.name &&
    a.maxAttendance === b.maxAttendance &&
    a.widthCm === b.widthCm &&
    a.lengthCm === b.lengthCm &&
    samePartitions(a.partitions, b.partitions) &&
    sameBlocks(a.blocks, b.blocks) &&
    sameDoors(a.doors, b.doors) &&
    a.tables.length === b.tables.length &&
    a.tables.every((table, index) => {
      const other = b.tables[index];
      return other !== undefined && sameLayout(table, other);
    })
  );
}
