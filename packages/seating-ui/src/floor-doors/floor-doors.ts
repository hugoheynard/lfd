import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from "@angular/core";
import type { SeatingDoor } from "@lfd/backoffice-contracts";

import { FloorGuides } from "../floor-guides/floor-guides";
import {
  doorMeasures,
  doorName,
  doorPath,
  doorPose,
  doorReach,
  type DoorSpot,
  nearestWall,
  onWall,
} from "../model/doors";
import type { FloorPoint } from "../model/geometry";
import type { WalledRoom } from "../model/partitions";
import { hasMoved, type PointerSpot, spotOf } from "../pointer-drag/pointer-drag";

export interface DoorMove extends DoorSpot {
  readonly index: number;
}

const STEP_CM = 10;
const BIG_STEP_CM = 50;
/** Le long du mur : vers la droite ou vers le bas, on s'éloigne de son début. */
const ALONG: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowUp: -1,
  ArrowRight: 1,
  ArrowDown: 1,
};

/** **Les portes, dans les murs de la salle.** Elles se glissent d'un mur à l'autre. */
@Component({
  // Un groupe SVG, pas un élément HTML : il vit dans le dessin de la salle.
  selector: "g[lfdFloorDoors]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FloorGuides],
  templateUrl: "./floor-doors.html",
  styleUrl: "./floor-doors.scss",
  // Échap vaut où que soit le clavier : le glisser ne donne pas toujours le focus.
  host: { "(document:keydown.escape)": "abandon()" },
})
export class FloorDoors {
  readonly doors = input.required<readonly SeatingDoor[]>();
  readonly room = input.required<WalledRoom>();
  readonly editable = input(false, { transform: booleanAttribute });
  readonly selectedIndex = input<number | null>(null);
  /** La porte qu'on amène de la bibliothèque, là où elle se poserait. */
  readonly preview = input<SeatingDoor | null>(null);
  /** Du pointeur au sol ; seule la salle sait où elle est à l'écran. */
  readonly pointAt = input.required<(spot: PointerSpot) => FloorPoint | null>();

  /** La portée de l'aimant, telle que la salle est agrandie ; zéro : coupé. */
  readonly magnetFor = input.required<(event: PointerEvent) => number>();
  readonly labelSize = input.required<number>();

  readonly doorSelected = output<number>();
  readonly doorMoved = output<DoorMove>();

  private readonly moving = linkedSignal<readonly SeatingDoor[], DoorMove | null>({
    source: () => this.doors(),
    computation: () => null,
  });
  private held: {
    readonly pointerId: number;
    readonly from: PointerSpot;
    readonly index: number;
    readonly widthCm: number;
  } | null = null;

  protected readonly drawn = computed(() => {
    const move = this.moving();
    return this.doors().flatMap((door, index) => {
      const spot = move?.index === index ? move : door;
      const shape = this.shapeOf({ ...door, ...spot });
      return shape === null ? [] : [{ ...shape, door, index, name: doorName(door, index) }];
    });
  });
  protected readonly ghost = computed(() => {
    const door = this.preview();
    return door === null ? null : this.shapeOf(door);
  });

  /** Les distances aux coins : la porte qu'on amène, qu'on déplace, ou qu'on a choisie. */
  protected readonly measures = computed(() => {
    const coming = this.preview();
    const move = this.moving();
    const index = move?.index ?? this.selectedIndex();
    const held = index === null ? undefined : this.doors()[index];
    const door = coming ?? (held === undefined ? null : { ...held, ...(move ?? {}) });
    return door === null || !this.editable() ? [] : doorMeasures(door, this.room());
  });

  private shapeOf(door: SeatingDoor) {
    const pose = doorPose(door, this.room());
    if (pose === null) {
      return null;
    }
    const { xCm, yCm, rotationDeg } = pose;
    return {
      widthCm: door.widthCm,
      reachCm: doorReach(door.widthCm),
      transform: `translate(${xCm} ${yCm}) rotate(${rotationDeg})`,
      path: doorPath(door.widthCm),
      // Le nom se lit à l'endroit, quel que soit le mur.
      labelTransform: `translate(0 ${doorReach(door.widthCm) + 1.2 * this.labelSize()}) rotate(${-rotationDeg})`,
    };
  }

  protected grab(event: PointerEvent, door: SeatingDoor, index: number): void {
    if (!this.editable() || event.button !== 0) {
      return;
    }
    this.doorSelected.emit(index);
    this.held = {
      pointerId: event.pointerId,
      from: spotOf(event),
      index,
      widthCm: door.widthCm,
    };
    if (event.currentTarget instanceof Element) {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
  }

  protected drag(event: PointerEvent): void {
    const { held } = this;
    if (held?.pointerId !== event.pointerId) {
      return;
    }
    if (this.moving() === null && !hasMoved(held.from, event)) {
      return;
    }
    const point = this.pointAt()(spotOf(event));
    if (point !== null) {
      this.moving.set({
        index: held.index,
        ...nearestWall(point, held.widthCm, this.room(), this.magnetFor()(event)),
      });
    }
  }

  protected release(event: PointerEvent): void {
    if (this.held?.pointerId !== event.pointerId) {
      return;
    }
    this.held = null;
    const move = this.moving();
    if (move !== null) {
      this.doorMoved.emit(move);
    }
  }

  /** Échap, ou un geste interrompu : la porte revient. */
  protected abandon(): void {
    this.held = null;
    this.moving.set(null);
  }

  protected pressKey(event: KeyboardEvent, door: SeatingDoor, index: number): void {
    if (!this.editable()) {
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this.doorSelected.emit(index);
      return;
    }
    const direction = ALONG[event.key];
    if (direction !== undefined) {
      event.preventDefault();
      const step = direction * (event.shiftKey ? BIG_STEP_CM : STEP_CM);
      const spot = onWall(door.wall, door.atCm + step, door.widthCm, this.room(), door.flipped);
      this.doorMoved.emit({ index, ...spot });
    }
  }
}
