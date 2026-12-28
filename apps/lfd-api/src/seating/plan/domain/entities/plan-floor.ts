import { checkedBlocks } from "../../../shared/domain/blocks.js";
import { checkedDoors, type DecoratedFloor } from "../../../shared/domain/doors.js";
import { checkedPartitions } from "../../../shared/domain/partitions.js";
import {
  checkedFloor,
  checkedTable,
  type TableLayout,
} from "../../../shared/domain/table-layout.js";
import {
  InvalidSpaceSpotError,
  LastSpaceError,
  PlanSpaceNotFoundError,
  SetupWithoutSpaceError,
  SpaceAlreadyPlacedError,
  SpacesOverlapError,
  TooManySpacesError,
} from "../errors/space-errors.js";

/** Un point du plan, en centimètres ; il peut être négatif. */
export interface PlanPoint {
  readonly xCm: number;
  readonly yCm: number;
}

/** Un espace à poser, avec son décor dans SON repère ; `xCm`, `yCm` : son coin en haut à gauche. */
export interface SpaceToPlace extends DecoratedFloor, PlanPoint {
  readonly name: string;
  /** L'espace du lieu dont il est la copie ; `null` : dessiné vide. */
  readonly roomId: string | null;
  /** La mise en place copiée, une trace ; `null` : aucune. */
  readonly setupId: string | null;
}

export interface PlanSpace extends SpaceToPlace {
  /** Unique dans le plan ; il ne change pas quand un autre part. */
  readonly number: number;
}

const MAX_SPACES = 12;
const MAX_REACH_CM = 100_000;

/**
 * **Le sol d'une soirée** : des espaces côte à côte, qui se touchent mais ne se recouvrent pas.
 *
 * L'origine ne bouge jamais, même quand un espace se pose à gauche du premier : les tables
 * qu'un autre écran s'apprête à enregistrer gardent leur sens. Une table appartient à
 * l'espace où est son centre ; rien ne l'écrit, donc rien ne peut le contredire.
 */
export class PlanFloor {
  private constructor(readonly spaces: readonly PlanSpace[]) {}

  static rehydrate(spaces: readonly PlanSpace[]): PlanFloor {
    return new PlanFloor(spaces);
  }

  /** @throws {InvalidFloorError} et les refus du décor. */
  static of(first: Omit<SpaceToPlace, "xCm" | "yCm">): PlanFloor {
    return new PlanFloor([]).with({ ...first, xCm: 0, yCm: 0 });
  }

  /**
   * @throws {TooManySpacesError}
   * @throws {SpaceAlreadyPlacedError} un même endroit n'est pas deux fois dans la soirée.
   * @throws {SetupWithoutSpaceError}
   * @throws {SpacesOverlapError}
   */
  with(space: SpaceToPlace): PlanFloor {
    if (this.spaces.length >= MAX_SPACES) {
      throw new TooManySpacesError(MAX_SPACES);
    }
    if (space.roomId !== null && this.spaces.some(({ roomId }) => roomId === space.roomId)) {
      throw new SpaceAlreadyPlacedError(space.name);
    }
    if (space.roomId === null && space.setupId !== null) {
      throw new SetupWithoutSpaceError();
    }
    const size = checkedFloor(space);
    const partitions = checkedPartitions(space.partitions, size);
    const placed: PlanSpace = {
      number: Math.max(0, ...this.spaces.map(({ number }) => number)) + 1,
      name: space.name,
      roomId: space.roomId,
      setupId: space.setupId,
      ...checkedSpot(space),
      ...size,
      partitions,
      blocks: checkedBlocks(space.blocks, size),
      doors: checkedDoors(space.doors, size, partitions),
    };
    this.assertClear(placed);
    return new PlanFloor([...this.spaces, placed]);
  }

  /** @throws {SpacesOverlapError} */
  moved(number: number, to: PlanPoint): PlanFloor {
    const next = { ...this.space(number), ...checkedSpot(to) };
    this.assertClear(next);
    return new PlanFloor(this.spaces.map((held) => (held.number === number ? next : held)));
  }

  /** Le même sol, l'espace disant d'où viennent maintenant ses tables. */
  laidOut(number: number, setupId: string | null): PlanFloor {
    const next = { ...this.space(number), setupId };
    return new PlanFloor(this.spaces.map((held) => (held.number === number ? next : held)));
  }

  /** @throws {LastSpaceError} un plan a toujours un sol. */
  without(number: number): PlanFloor {
    this.space(number);
    if (this.spaces.length === 1) {
      throw new LastSpaceError();
    }
    return new PlanFloor(this.spaces.filter((held) => held.number !== number));
  }

  /** @throws {PlanSpaceNotFoundError} */
  space(number: number): PlanSpace {
    const space = this.spaces.find((held) => held.number === number);
    if (space === undefined) {
      throw new PlanSpaceNotFoundError();
    }
    return space;
  }

  /** L'espace qui porte ce point ; sur un mur commun, le premier posé. `null` : dans le vide. */
  spaceAt({ xCm, yCm }: PlanPoint): PlanSpace | null {
    return (
      this.spaces.find(
        (space) =>
          xCm >= space.xCm &&
          xCm <= space.xCm + space.widthCm &&
          yCm >= space.yCm &&
          yCm <= space.yCm + space.lengthCm,
      ) ?? null
    );
  }

  /** Le nom de l'espace de ce point ; `null` s'il n'y en a qu'un, où rien n'est à distinguer. */
  spaceNameAt(point: PlanPoint): string | null {
    const space = this.spaces.length > 1 ? this.spaceAt(point) : null;
    return space === null ? null : nameOf(space);
  }

  /** @throws {InvalidTableError} dont : son centre n'est dans aucun espace. */
  checked(table: TableLayout): TableLayout {
    const space = this.spaceAt(table) ?? this.spaces[0];
    if (space === undefined) {
      throw new PlanSpaceNotFoundError();
    }
    // Hors de tout espace, le premier la refuse dans ses mots.
    const local = checkedTable(shifted(table, { xCm: -space.xCm, yCm: -space.yCm }), space);
    return shifted(local, space);
  }

  private assertClear(space: PlanSpace): void {
    const met = this.spaces.find((held) => held.number !== space.number && overlap(held, space));
    if (met !== undefined) {
      throw new SpacesOverlapError(nameOf(space), nameOf(met));
    }
  }
}

/** La même, ailleurs. */
export function shifted<T extends PlanPoint>(held: T, { xCm, yCm }: PlanPoint): T {
  return { ...held, xCm: held.xCm + xCm, yCm: held.yCm + yCm };
}

function nameOf({ name, number }: PlanSpace): string {
  return name === "" ? `Espace ${String(number)}` : name;
}

/** Bord à bord, ils ne se recouvrent pas. */
function overlap(a: PlanSpace, b: PlanSpace): boolean {
  return (
    a.xCm < b.xCm + b.widthCm &&
    b.xCm < a.xCm + a.widthCm &&
    a.yCm < b.yCm + b.lengthCm &&
    b.yCm < a.yCm + a.lengthCm
  );
}

function checkedSpot({ xCm, yCm }: PlanPoint): PlanPoint {
  if (![xCm, yCm].every((cm) => Number.isSafeInteger(cm) && Math.abs(cm) <= MAX_REACH_CM)) {
    throw new InvalidSpaceSpotError();
  }
  return { xCm, yCm };
}
