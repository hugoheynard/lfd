import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import type { SeatingBlock, SeatingOutlineNode } from "@lfd/backoffice-contracts";

import { frameOf } from "../model/block-outline";
import { outlined } from "../model/blocks";
import {
  anchorOf,
  bentSide,
  handleOf,
  type HandleSide,
  isSmooth,
  movedHandle,
  movedNode,
  sideMiddle,
  splitSide,
} from "../model/free-outline";
import { type FloorPoint, type FloorSize, localTo, placed } from "../model/geometry";
import { hasMoved, type PointerSpot, spotOf } from "../pointer-drag/pointer-drag";

const STEP_CM = 5;
const BIG_STEP_CM = 25;
const ARROWS: Readonly<Record<string, FloorPoint>> = {
  ArrowLeft: { xCm: -1, yCm: 0 },
  ArrowRight: { xCm: 1, yCm: 0 },
  ArrowUp: { xCm: 0, yCm: -1 },
  ArrowDown: { xCm: 0, yCm: 1 },
};

/** Ce qu'on tire : un point, le milieu d'un côté, ou une poignée. */
interface Grip {
  readonly what: "node" | "side" | HandleSide;
  readonly index: number;
}

/**
 * **Reprendre un contour à la main** : un point se déplace, un côté se courbe par son
 * milieu, une poignée de Bézier affine. Alt casse un point doux en angle.
 */
@Component({
  // Un groupe SVG, dans le dessin de la salle.
  selector: "g[lfdOutlineEditor]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./outline-editor.html",
  styleUrl: "./outline-editor.scss",
  host: { "(document:keydown.escape)": "abandon()" },
})
export class OutlineEditor {
  /** Tel que dessiné, déplacement en cours compris. */
  readonly block = input.required<SeatingBlock>();
  readonly room = input.required<FloorSize>();
  readonly selectedNode = input<number | null>(null);
  readonly pointAt = input.required<(spot: PointerSpot) => FloorPoint | null>();
  readonly magnetFor = input.required<(event: PointerEvent) => number>();
  readonly labelSize = input.required<number>();

  readonly nodeSelected = output<number>();
  readonly blockDragged = output<SeatingBlock | null>();
  readonly blockMoved = output<SeatingBlock>();

  protected readonly half = computed(() => this.labelSize() * 0.4);
  protected readonly nodes = computed(() =>
    this.block().outline.map((node, index) => ({
      index,
      at: this.inRoom(anchorOf(node)),
      label: `Point ${index + 1}, ${isSmooth(node) ? "doux" : "anguleux"}`,
    })),
  );
  protected readonly sides = computed(() => {
    const { outline } = this.block();
    return outline.flatMap((_, index) => {
      const middle = sideMiddle(outline, index);
      return middle === null ? [] : [{ index, at: this.inRoom(middle) }];
    });
  });
  protected readonly handles = computed(() => {
    const index = this.selectedNode();
    const node = index === null ? undefined : this.block().outline[index];
    if (index === null || node === undefined) {
      return [];
    }
    return (["in", "out"] as const).flatMap((side) => {
      const at = handleOf(node, side);
      return at === null
        ? []
        : [{ side, index, from: this.inRoom(anchorOf(node)), at: this.inRoom(at) }];
    });
  });

  private held: {
    readonly pointerId: number;
    readonly from: PointerSpot;
    readonly block: SeatingBlock;
    readonly grip: Grip;
    readonly latest: SeatingBlock | null;
  } | null = null;

  private inRoom(point: FloorPoint): FloorPoint {
    return placed(frameOf(this.block()), point);
  }

  protected grab(event: PointerEvent, what: Grip["what"], index: number): void {
    if (event.button !== 0) {
      return;
    }
    if (what === "node") {
      this.nodeSelected.emit(index);
    }
    this.held = {
      pointerId: event.pointerId,
      from: spotOf(event),
      block: this.block(),
      grip: { what, index },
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
    const { widthCm, lengthCm } = this.room();
    const inside = {
      xCm: Math.min(Math.max(point.xCm, 0), widthCm),
      yCm: Math.min(Math.max(point.yCm, 0), lengthCm),
    };
    const { block, grip } = held;
    const wanted = localTo(frameOf(block), inside);
    const latest = outlined(
      block,
      this.played(block.outline, grip, wanted, this.magnetFor()(event), event.altKey),
    );
    this.held = { ...held, latest };
    this.blockDragged.emit(latest);
  }

  private played(
    nodes: readonly SeatingOutlineNode[],
    { what, index }: Grip,
    wanted: FloorPoint,
    reachCm: number,
    breaks: boolean,
  ): readonly SeatingOutlineNode[] {
    switch (what) {
      case "node":
        return movedNode(nodes, index, wanted, reachCm);
      case "side":
        return bentSide(nodes, index, wanted, reachCm);
      default:
        return movedHandle(nodes, index, what, wanted, breaks);
    }
  }

  protected release(event: PointerEvent): void {
    const { held } = this;
    if (held?.pointerId !== event.pointerId) {
      return;
    }
    this.held = null;
    if (held.latest !== null) {
      this.blockMoved.emit(held.latest);
    }
  }

  /** Échap, ou un geste interrompu : le contour revient. */
  protected abandon(): void {
    if (this.held !== null) {
      this.held = null;
      this.blockDragged.emit(null);
    }
  }

  /** Un double clic sur un côté y pose un point. */
  protected split(index: number): void {
    const block = this.block();
    this.blockMoved.emit(outlined(block, splitSide(block.outline, index)));
    this.nodeSelected.emit(index + 1);
  }

  protected pressKey(event: KeyboardEvent, index: number): void {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this.nodeSelected.emit(index);
      return;
    }
    const arrow = ARROWS[event.key];
    const block = this.block();
    const node = block.outline[index];
    if (arrow !== undefined && node !== undefined) {
      event.preventDefault();
      const step = event.shiftKey ? BIG_STEP_CM : STEP_CM;
      const at = this.inRoom(anchorOf(node));
      const wanted = localTo(frameOf(block), {
        xCm: at.xCm + arrow.xCm * step,
        yCm: at.yCm + arrow.yCm * step,
      });
      this.nodeSelected.emit(index);
      this.blockMoved.emit(outlined(block, movedNode(block.outline, index, wanted, 0)));
    }
  }
}
