import type { SeatingRef } from "../../../channels/subjects/index.js";
import { StaleSeatingVersionError } from "../../../shared/domain/layout-errors.js";
import {
  furnitureFlaw,
  furnitureOf,
  type TableFurniture,
} from "../../../shared/domain/table-layout.js";
import {
  ArchivedTableModelError,
  InvalidTableModelError,
  InvalidTableModelNameError,
} from "../errors/table-model-errors.js";

export interface TableModelDescription extends TableFurniture {
  readonly name: string;
}

export interface TableModelSnapshot extends TableModelDescription {
  readonly id: string;
  readonly place: SeatingRef;
  /** `null` : en service. */
  readonly archivedAt: Date | null;
  readonly version: number;
}

const MAX_NAME = 60;

function checked(description: TableModelDescription): TableModelDescription {
  const name = description.name.trim();
  if (name === "" || name.length > MAX_NAME) {
    throw new InvalidTableModelNameError(MAX_NAME);
  }
  const flaw = furnitureFlaw(description);
  if (flaw !== null) {
    throw new InvalidTableModelError(name, flaw);
  }
  return { name, ...furnitureOf(description) };
}

/**
 * **Un modèle de table**, le mobilier d'un lieu : ses dimensions, ses places et
 * leur répartition. Une table posée en est une COPIE : le corriger ne change ni
 * salle, ni plan.
 */
export class TableModel {
  private constructor(
    readonly id: string,
    readonly place: SeatingRef,
    private current: TableModelDescription,
    private archivedAt: Date | null,
    private version: number,
  ) {}

  static add(
    identity: { id: string; place: SeatingRef },
    description: TableModelDescription,
  ): TableModel {
    return new TableModel(identity.id, identity.place, checked(description), null, 1);
  }

  static rehydrate(row: TableModelSnapshot): TableModel {
    return new TableModel(row.id, row.place, checked(row), row.archivedAt, row.version);
  }

  /** `false` : il disait déjà cela. */
  correct(description: TableModelDescription, seenVersion: number): boolean {
    const next = checked(description);
    if (JSON.stringify(next) === JSON.stringify(this.current)) {
      return false;
    }
    this.assertSeen(seenVersion);
    if (this.archivedAt !== null) {
      throw new ArchivedTableModelError(this.current.name);
    }
    this.current = next;
    this.version += 1;
    return true;
  }

  /** `false` : déjà archivé. */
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

  toPersistence(): TableModelSnapshot {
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
}
