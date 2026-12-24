import type { SeatingRoom } from "../../../room/domain/entities/seating-room.js";
import { StaleSeatingVersionError } from "../../../shared/domain/layout-errors.js";
import {
  areOnFloor,
  assertTableSet,
  checkedTable,
  sameTables,
  type Floor,
  type TableLayout,
} from "../../../shared/domain/table-layout.js";
import {
  InvalidSetupNameError,
  SetupNameTakenError,
  SetupOutsideRoomError,
} from "../errors/setup-errors.js";

export interface SetupDrawing {
  readonly name: string;
  readonly tables: readonly TableLayout[];
}

export interface SetupSnapshot extends SetupDrawing {
  readonly id: string;
  readonly roomId: string;
  /** `null` : en service. */
  readonly archivedAt: Date | null;
  readonly version: number;
}

/** L'espace qui la porte, verrouillé, et les mises en place qui y sont en service. */
export interface HostRoom {
  readonly room: SeatingRoom;
  readonly inService: readonly Pick<SetupSnapshot, "id" | "name">[];
}

const MAX_NAME = 120;

function checked(drawing: SetupDrawing, floor: Floor): SetupDrawing {
  const name = drawing.name.trim();
  if (name === "" || name.length > MAX_NAME) {
    throw new InvalidSetupNameError(MAX_NAME);
  }
  assertTableSet(drawing.tables);
  const tables = drawing.tables
    .map((table) => checkedTable(table, floor))
    .sort((a, b) => a.number - b.number);
  return { name, tables };
}

/**
 * **Une mise en place** : des tables posées dans UN espace, pour toujours le sien.
 * Un plan en prend une copie, donc la corriger ne bouge aucune soirée ouverte.
 *
 * En service, toutes ses tables ont leur centre dans le sol de l'espace, et son
 * nom y est unique. Archivée, elle peut en être sortie : elle se corrige alors
 * avant de revenir.
 */
export class SeatingSetup {
  private constructor(
    readonly id: string,
    readonly roomId: string,
    private current: SetupDrawing,
    private archivedAt: Date | null,
    private version: number,
  ) {}

  /**
   * @throws {ArchivedRoomError}
   * @throws {InvalidTableError} dont : une table hors du sol.
   * @throws {SetupNameTakenError}
   */
  static draw(id: string, drawing: SetupDrawing, host: HostRoom): SeatingSetup {
    const drawn = checked(drawing, host.room.floorToLayOut());
    const setup = new SeatingSetup(id, host.room.id, drawn, null, 1);
    setup.assertNameFree(drawn.name, host);
    return setup;
  }

  /** Le sol n'est pas revérifié : une archivée qui en est sortie doit se lire et se corriger. */
  static rehydrate(row: SetupSnapshot): SeatingSetup {
    const { id, roomId, name, tables, archivedAt, version } = row;
    return new SeatingSetup(id, roomId, { name, tables }, archivedAt, version);
  }

  /** `false` : elle disait déjà cela. Archivée, elle se corrige aussi. */
  correct(drawing: SetupDrawing, seenVersion: number, host: HostRoom): boolean {
    const next = checked(drawing, host.room.floorToLayOut());
    if (next.name === this.current.name && sameTables(next.tables, this.current.tables)) {
      return false;
    }
    this.assertSeen(seenVersion);
    if (this.archivedAt === null) {
      this.assertNameFree(next.name, host);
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

  /**
   * `false` : déjà en service.
   *
   * @throws {ArchivedRoomError}
   * @throws {SetupOutsideRoomError} l'espace a rétréci pendant qu'elle était archivée.
   * @throws {SetupNameTakenError} une autre a pris son nom entre-temps.
   */
  restoreToService(seenVersion: number, host: HostRoom): boolean {
    if (this.archivedAt === null) {
      return false;
    }
    this.assertSeen(seenVersion);
    if (!areOnFloor(this.current.tables, host.room.floorToLayOut())) {
      throw new SetupOutsideRoomError(this.current.name);
    }
    this.assertNameFree(this.current.name, host);
    this.archivedAt = null;
    this.version += 1;
    return true;
  }

  toPersistence(): SetupSnapshot {
    return {
      id: this.id,
      roomId: this.roomId,
      ...this.current,
      archivedAt: this.archivedAt,
      version: this.version,
    };
  }

  private assertNameFree(name: string, { inService }: HostRoom): void {
    if (inService.some((other) => other.id !== this.id && other.name === name)) {
      throw new SetupNameTakenError(name);
    }
  }

  private assertSeen(seenVersion: number): void {
    if (this.version !== seenVersion) {
      throw new StaleSeatingVersionError(this.current.name);
    }
  }
}
