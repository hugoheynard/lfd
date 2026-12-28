import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from "@angular/core";
import type { SeatingPartition } from "@lfd/backoffice-contracts";

import { FloorGuides } from "../floor-guides/floor-guides";
import { type Measure, measuresAround } from "../model/alignment";
import type { FloorPoint } from "../model/geometry";
import {
  endOf,
  movedBy,
  PARTITION_CM,
  type PartitionEnd,
  partitionFootprint,
  partitionLength,
  startOf,
  straightFootprints,
  stretched,
  type WalledRoom,
} from "../model/partitions";
import { hasMoved, type PointerSpot, spotOf } from "../pointer-drag/pointer-drag";

const STEP_CM = 10;
const BIG_STEP_CM = 50;
const ARROWS: Readonly<Record<string, FloorPoint>> = {
  ArrowLeft: { xCm: -1, yCm: 0 },
  ArrowRight: { xCm: 1, yCm: 0 },
  ArrowUp: { xCm: 0, yCm: -1 },
  ArrowDown: { xCm: 0, yCm: 1 },
};

/**
 * **Les cloisons.** On les prend par le milieu pour les déplacer, par un bout pour les
 * étirer ou les tourner. Le glisser en cours remonte à la salle : les portes suivent.
 */
@Component({
  // Un groupe SVG, dans le dessin de la salle.
  selector: "g[lfdFloorPartitions]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FloorGuides],
  templateUrl: "./floor-partitions.html",
  styleUrl: "./floor-partitions.scss",
  // Échap vaut où que soit le clavier : le glisser ne donne pas toujours le focus.
  host: { "(document:keydown.escape)": "abandon()" },
})
export class FloorPartitions {
  /** La salle et ses cloisons, déplacement en cours compris. */
  readonly room = input.required<WalledRoom>();
  readonly editable = input(false, { transform: booleanAttribute });
  readonly selectedNumber = input<number | null>(null);
  /** La cloison qu'on amène de la bibliothèque. */
  readonly preview = input<SeatingPartition | null>(null);
  readonly pointAt = input.required<(spot: PointerSpot) => FloorPoint | null>();
  readonly magnetFor = input.required<(event: PointerEvent) => number>();
  readonly labelSize = input.required<number>();

  readonly partitionSelected = output<number>();
  /** Pendant le glisser ; `null` : abandonné. */
  readonly partitionDragged = output<SeatingPartition | null>();
  readonly partitionMoved = output<SeatingPartition>();

  protected readonly thickness = PARTITION_CM;
  protected readonly partitions = computed(() => this.room().partitions ?? []);
  protected readonly handleRadius = computed(() => this.labelSize() * 0.6);
  protected readonly handles = computed(() => {
    const chosen = this.partitions().find(({ number }) => number === this.selectedNumber());
    return chosen === undefined || !this.editable()
      ? []
      : [
          { partition: chosen, end: "start" as const, at: startOf(chosen) },
          { partition: chosen, end: "end" as const, at: endOf(chosen) },
        ];
  });
  /** Sa longueur, et droite, ce qui la sépare des murs et des autres. */
  protected readonly measures = computed<readonly Measure[]>(() => {
    const chosen =
      this.preview() ?? this.partitions().find(({ number }) => number === this.selectedNumber());
    if (chosen === undefined || !this.editable()) {
      return [];
    }
    const others = this.partitions().filter(({ number }) => number !== chosen.number);
    const own = { from: startOf(chosen), to: endOf(chosen), cm: partitionLength(chosen) };
    return straightFootprints([chosen]).length === 0
      ? [own]
      : [
          own,
          ...measuresAround(partitionFootprint(chosen), straightFootprints(others), this.room()),
        ];
  });

  private held: {
    readonly pointerId: number;
    readonly from: PointerSpot;
    readonly at: FloorPoint;
    readonly partition: SeatingPartition;
    /** `null` : on la déplace d'un bloc. */
    readonly end: PartitionEnd | null;
    readonly latest: SeatingPartition | null;
  } | null = null;

  protected nameOf(partition: SeatingPartition): string {
    return `Cloison ${partition.number}, ${partitionLength(partition)} centimètres`;
  }

  protected grab(
    event: PointerEvent,
    partition: SeatingPartition,
    end: PartitionEnd | null = null,
  ): void {
    const at = this.pointAt()(spotOf(event));
    if (!this.editable() || event.button !== 0 || at === null) {
      return;
    }
    this.partitionSelected.emit(partition.number);
    this.held = {
      pointerId: event.pointerId,
      from: spotOf(event),
      at,
      partition,
      end,
      latest: null,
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
    if (held.latest === null && !hasMoved(held.from, event)) {
      return;
    }
    const point = this.pointAt()(spotOf(event));
    if (point === null) {
      return;
    }
    const { partition, end, at } = held;
    const reach = this.magnetFor()(event);
    const latest =
      end === null
        ? movedBy(
            partition,
            { xCm: point.xCm - at.xCm, yCm: point.yCm - at.yCm },
            this.room(),
            reach,
          )
        : stretched(partition, end, point, this.room(), reach);
    this.held = { ...held, latest };
    this.partitionDragged.emit(latest);
  }

  protected release(event: PointerEvent): void {
    const { held } = this;
    if (held?.pointerId !== event.pointerId) {
      return;
    }
    this.held = null;
    if (held.latest !== null) {
      this.partitionMoved.emit(held.latest);
    }
  }

  /** Échap, ou un geste interrompu : la cloison revient. */
  protected abandon(): void {
    if (this.held !== null) {
      this.held = null;
      this.partitionDragged.emit(null);
    }
  }

  protected pressKey(event: KeyboardEvent, partition: SeatingPartition): void {
    if (!this.editable()) {
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this.partitionSelected.emit(partition.number);
      return;
    }
    const arrow = ARROWS[event.key];
    if (arrow !== undefined) {
      event.preventDefault();
      const step = event.shiftKey ? BIG_STEP_CM : STEP_CM;
      const by = { xCm: arrow.xCm * step, yCm: arrow.yCm * step };
      this.partitionMoved.emit(movedBy(partition, by, this.room(), 0));
    }
  }
}
