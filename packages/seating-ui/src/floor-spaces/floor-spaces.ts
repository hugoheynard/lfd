import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  output,
} from "@angular/core";

import { FloorBlocks } from "../floor-blocks/floor-blocks";
import { FloorDoors } from "../floor-doors/floor-doors";
import { FloorPartitions } from "../floor-partitions/floor-partitions";
import type { FloorPoint } from "../model/geometry";
import {
  type FloorSpace,
  landingOf,
  passagesOf,
  roomOf,
  sizeLabel,
  spaceName,
} from "../model/spaces";
import { hasMoved, type PointerSpot, spotOf } from "../pointer-drag/pointer-drag";

const GRID_CM = 100;
const STEP_CM = 10;
const BIG_STEP_CM = 50;
const QUIET_MS = 500;
/** Un mur s'aimante de plus loin qu'une table : on vise un espace entier. */
const WALL_MAGNET = 3;
/** La largeur d'un caractère, en part de sa hauteur. */
const GLYPH_EM = 0.6;

const ARROWS: Readonly<Record<string, FloorPoint>> = {
  ArrowLeft: { xCm: -1, yCm: 0 },
  ArrowRight: { xCm: 1, yCm: 0 },
  ArrowUp: { xCm: 0, yCm: -1 },
  ArrowDown: { xCm: 0, yCm: 1 },
};

/**
 * **Les espaces posés dans un plan**, avec leur décor et leurs passages. Le décor ne s'y
 * change pas ; un espace se prend par son étiquette, et l'hôte dit où sont ses tables.
 */
@Component({
  selector: "g[lfdFloorSpaces]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FloorBlocks, FloorDoors, FloorPartitions],
  templateUrl: "./floor-spaces.html",
  styleUrl: "./floor-spaces.scss",
  host: { "(document:keydown.escape)": "abandon()" },
})
export class FloorSpaces {
  readonly spaces = input.required<readonly FloorSpace[]>();
  readonly editable = input(false, { transform: booleanAttribute });
  readonly selectedNumber = input<number | null>(null);
  /** L'espace qu'on amène de la bibliothèque, là où il se poserait. */
  readonly preview = input<FloorSpace | null>(null);
  readonly pointAt = input.required<(spot: PointerSpot) => FloorPoint | null>();
  readonly magnetFor = input.required<(event: PointerEvent) => number>();
  readonly labelSize = input.required<number>();

  readonly spaceSelected = output<number>();
  /** Pendant le glisser : l'espace là où il est, ou `null` s'il est revenu. */
  readonly spaceDragged = output<FloorSpace | null>();
  readonly spaceMoved = output<FloorSpace>();

  private readonly moving = linkedSignal<readonly FloorSpace[], FloorSpace | null>({
    source: () => this.spaces(),
    computation: () => null,
  });
  private held: {
    readonly pointerId: number;
    readonly from: PointerSpot;
    readonly space: FloorSpace;
    readonly offset: FloorPoint;
  } | null = null;
  private quiet: ReturnType<typeof setTimeout> | undefined;

  private readonly shown = computed(() => {
    const moving = this.moving();
    return this.spaces().map((space) => (space.number === moving?.number ? moving : space));
  });
  protected readonly drawn = computed(() =>
    this.shown().map((space) => ({
      space,
      room: roomOf(space),
      grid: gridOf(space),
      transform: `translate(${space.xCm} ${space.yCm})`,
      name: spaceName(space),
      label: `${spaceName(space)}, espace de ${sizeLabel(space)}`,
      tagWidth: (spaceName(space).length * GLYPH_EM + 1.2) * this.labelSize(),
    })),
  );
  /** Seul et sans rien à en faire, un espace n'a pas besoin d'étiquette. */
  protected readonly tagged = computed(() => this.editable() || this.spaces().length > 1);
  protected readonly passages = computed(() =>
    passagesOf(this.shown())
      .map(({ from, to }) => `M${from.xCm} ${from.yCm}L${to.xCm} ${to.yCm}`)
      .join(""),
  );
  protected readonly ghostName = computed(() => {
    const space = this.preview();
    return space === null ? "" : spaceName(space);
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.quiet));
  }

  protected grab(event: PointerEvent, space: FloorSpace): void {
    const point = this.pointAt()(spotOf(event));
    if (!this.editable() || event.button !== 0 || point === null) {
      return;
    }
    this.settle();
    this.spaceSelected.emit(space.number);
    this.held = {
      pointerId: event.pointerId,
      from: spotOf(event),
      space,
      offset: { xCm: point.xCm - space.xCm, yCm: point.yCm - space.yCm },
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
      const wanted = { xCm: point.xCm - held.offset.xCm, yCm: point.yCm - held.offset.yCm };
      this.show(held.space, wanted, WALL_MAGNET * this.magnetFor()(event));
    }
  }

  protected release(event: PointerEvent): void {
    if (this.held?.pointerId === event.pointerId) {
      this.held = null;
      this.settle();
    }
  }

  /** Échap, ou un geste interrompu : il revient, avec ses tables. */
  protected abandon(): void {
    clearTimeout(this.quiet);
    this.held = null;
    if (this.moving() !== null) {
      this.moving.set(null);
      this.spaceDragged.emit(null);
    }
  }

  protected pressKey(event: KeyboardEvent, space: FloorSpace): void {
    if (!this.editable()) {
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this.spaceSelected.emit(space.number);
      return;
    }
    const arrow = ARROWS[event.key];
    if (arrow !== undefined) {
      event.preventDefault();
      clearTimeout(this.quiet);
      const step = event.shiftKey ? BIG_STEP_CM : STEP_CM;
      // `space` est déjà là où le dernier appui l'a mis.
      const to = { xCm: space.xCm + arrow.xCm * step, yCm: space.yCm + arrow.yCm * step };
      this.show(space, to, 0);
    }
  }

  /** Plusieurs appuis ne font qu'un déplacement. */
  protected releaseKey(event: KeyboardEvent): void {
    if (ARROWS[event.key] !== undefined) {
      this.quiet = setTimeout(() => this.settle(), QUIET_MS);
    }
  }

  protected settle(): void {
    clearTimeout(this.quiet);
    const moving = this.moving();
    const origin = this.spaces().find(({ number }) => number === moving?.number);
    if (this.held !== null || moving === null || origin === undefined) {
      return;
    }
    if (moving.xCm === origin.xCm && moving.yCm === origin.yCm) {
      this.abandon();
    } else {
      this.spaceMoved.emit(moving);
    }
  }

  private show(space: FloorSpace, wanted: FloorPoint, reachCm: number): void {
    const others = this.spaces().filter(({ number }) => number !== space.number);
    const moved = { ...space, ...landingOf(space, wanted, others, reachCm) };
    this.moving.set(moved);
    this.spaceDragged.emit(moved);
  }
}

function gridOf({ widthCm, lengthCm }: FloorSpace): string {
  const lines = (sizeCm: number) =>
    Array.from({ length: Math.floor(sizeCm / GRID_CM) }, (_, index) => (index + 1) * GRID_CM);
  return [
    ...lines(widthCm).map((x) => `M${x} 0V${lengthCm}`),
    ...lines(lengthCm).map((y) => `M0 ${y}H${widthCm}`),
  ].join("");
}
