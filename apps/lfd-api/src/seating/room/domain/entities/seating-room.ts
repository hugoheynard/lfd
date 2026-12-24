import type { SeatingRef } from "../../../channels/subjects/index.js";
import { checkedBlocks, sameBlocks } from "../../../shared/domain/blocks.js";
import { checkedDoors, sameDoors, type DecoratedFloor } from "../../../shared/domain/doors.js";
import { checkedPartitions, samePartitions } from "../../../shared/domain/partitions.js";
import { StaleSeatingVersionError } from "../../../shared/domain/layout-errors.js";
import {
  areOnFloor,
  checkedFloor,
  type Floor,
  type TableLayout,
} from "../../../shared/domain/table-layout.js";
import {
  ArchivedRoomError,
  InvalidRoomAttendanceError,
  InvalidRoomNameError,
} from "../errors/room-errors.js";
import {
  ArchivedSetupError,
  SeatingSetupNotFoundError,
  SetupOutsideRoomError,
  SetupsLeftOutsideError,
} from "../../../setup/domain/errors/setup-errors.js";

export interface RoomDrawing extends DecoratedFloor {
  readonly name: string;
  /** Combien de personnes y tiennent en même temps ; `null` : pas encore dit. */
  readonly maxAttendance: number | null;
}

/** Ce que l'espace regarde d'une mise en place : son nom et ses tables. */
export interface LaidTables {
  readonly name: string;
  readonly tables: readonly TableLayout[];
}

/** Une mise en place à copier avec l'espace. */
export interface SetupToCopy extends LaidTables {
  readonly roomId: string;
  readonly archivedAt: Date | null;
}

/** L'espace et les tables d'une de ses mises en place, tels qu'un plan les copie. */
export interface LaidOutRoom {
  readonly drawing: RoomDrawing;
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
  return { name, maxAttendance, ...floor, partitions, blocks, doors };
}

/**
 * **Une salle**, d'un seul lieu et pour toujours : ses murs et son décor. Ses tables
 * sont dans ses mises en place (`SeatingSetup`). Un plan en prend une copie, donc la
 * corriger ne bouge aucune soirée déjà ouverte.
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
   * Le sol où poser une mise en place.
   *
   * @throws {ArchivedRoomError}
   */
  floorToLayOut(): Floor {
    this.refuseIfArchived();
    return { widthCm: this.current.widthCm, lengthCm: this.current.lengthCm };
  }

  /**
   * Ce qu'un plan copie. Les deux sont lus sans verrou : le sol se revérifie ici, au cas
   * où l'un aurait changé entre les deux lectures.
   *
   * @param setup `null` : sans table.
   * @throws {ArchivedRoomError} une salle retirée du choix n'ouvre plus de plan.
   * @throws {SeatingSetupNotFoundError} elle est d'un autre espace.
   * @throws {ArchivedSetupError}
   * @throws {SetupOutsideRoomError}
   */
  copyWith(setup: SetupToCopy | null): LaidOutRoom {
    this.refuseIfArchived();
    if (setup === null) {
      return { drawing: this.current, tables: [] };
    }
    if (setup.roomId !== this.id) {
      throw new SeatingSetupNotFoundError();
    }
    if (setup.archivedAt !== null) {
      throw new ArchivedSetupError(setup.name);
    }
    if (!areOnFloor(setup.tables, this.current)) {
      throw new SetupOutsideRoomError(setup.name);
    }
    return { drawing: this.current, tables: setup.tables };
  }

  /**
   * `false` : elle disait déjà cela.
   *
   * @param setups ses mises en place en service, lues une fois l'espace verrouillé.
   * @throws {SetupsLeftOutsideError} des tables se retrouveraient hors du sol.
   */
  correct(drawing: RoomDrawing, seenVersion: number, setups: readonly LaidTables[]): boolean {
    const next = checked(drawing);
    if (sameDrawing(this.current, next)) {
      return false;
    }
    this.assertSeen(seenVersion);
    this.refuseIfArchived();
    const outside = setups.filter(({ tables }) => !areOnFloor(tables, next));
    if (outside.length > 0) {
      throw new SetupsLeftOutsideError(outside.map(({ name }) => name));
    }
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
    sameDoors(a.doors, b.doors)
  );
}
