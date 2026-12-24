import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from "@angular/core";
import type { SeatingBlock, SeatingBlockTexture } from "@lfd/backoffice-contracts";

import { FloorGuides } from "../floor-guides/floor-guides";
import { type Guide, type Measure, measuresAround } from "../model/alignment";
import {
  bentBlock,
  blockName,
  type Corner,
  CORNERS,
  movedBlock,
  onBlock,
  resizedBlock,
  solidFootprints,
  turnedBlock,
} from "../model/blocks";
import { armEnd, type ArmSide, blockBounds, blockPath } from "../model/block-outline";
import type { FloorPoint, FloorSize, Footprint } from "../model/geometry";
import { OutlineEditor } from "../outline-editor/outline-editor";
import { hasMoved, type PointerSpot, spotOf } from "../pointer-drag/pointer-drag";

const STEP_CM = 10;
const BIG_STEP_CM = 50;
const ARROWS: Readonly<Record<string, FloorPoint>> = {
  ArrowLeft: { xCm: -1, yCm: 0 },
  ArrowRight: { xCm: 1, yCm: 0 },
  ArrowUp: { xCm: 0, yCm: -1 },
  ArrowDown: { xCm: 0, yCm: 1 },
};

/** Un motif SVG se désigne par un identifiant, unique dans la page. */
let nextLayer = 0;

type Gesture = "move" | "turn" | ArmSide | Corner;

/**
 * **Bars, meubles et zones.** On les prend pour les déplacer, par un coin pour les
 * redimensionner, par la poignée du dessus pour les tourner. Le bout d'une branche règle sa longueur et son angle.
 */
@Component({
  // Un groupe SVG, dans le dessin de la salle.
  selector: "g[lfdFloorBlocks]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FloorGuides, OutlineEditor],
  templateUrl: "./floor-blocks.html",
  styleUrl: "./floor-blocks.scss",
  // Échap vaut où que soit le clavier : le glisser ne donne pas toujours le focus.
  host: { "(document:keydown.escape)": "abandon()" },
})
export class FloorBlocks {
  /** Tels que dessinés, déplacement en cours compris. */
  readonly blocks = input.required<readonly SeatingBlock[]>();
  readonly room = input.required<FloorSize>();
  /** Ce sur quoi s'aligner et se mesurer, en plus des autres blocs. */
  readonly obstacles = input<readonly Footprint[]>([]);
  readonly editable = input(false, { transform: booleanAttribute });
  readonly selectedNumber = input<number | null>(null);
  readonly preview = input<SeatingBlock | null>(null);
  readonly pointAt = input.required<(spot: PointerSpot) => FloorPoint | null>();
  readonly magnetFor = input.required<(event: PointerEvent) => number>();
  readonly labelSize = input.required<number>();
  /** Le contour du bloc choisi se reprend point par point. */
  readonly outlineOpen = input(false, { transform: booleanAttribute });
  readonly selectedNode = input<number | null>(null);

  readonly blockSelected = output<number>();
  /** Pendant le glisser ; `null` : abandonné. */
  readonly blockDragged = output<SeatingBlock | null>();
  readonly blockMoved = output<SeatingBlock>();
  readonly nodeSelected = output<number>();
  /** Double clic : reprendre le contour de ce bloc. */
  readonly outlineAsked = output<SeatingBlock>();

  protected readonly guides = signal<readonly Guide[]>([]);
  protected readonly drawn = computed(() =>
    // Les zones dessous : un bar posé dans un passage reste visible.
    [...this.blocks()]
      .sort((a, b) => Number(b.kind === "zone") - Number(a.kind === "zone"))
      .map((block) => this.shapeOf(block)),
  );
  protected readonly ghost = computed(() => {
    const block = this.preview();
    return block === null ? null : this.shapeOf(block);
  });
  protected readonly outlinedBlock = computed(() => {
    const block = this.chosen();
    const open = this.outlineOpen() && this.editable() && block?.outline.length !== 0;
    return open ? block : null;
  });
  private readonly chosen = computed(
    () => this.blocks().find(({ number }) => number === this.selectedNumber()) ?? null,
  );
  protected readonly handles = computed(() => {
    const block = this.chosen();
    if (block === null || !this.editable() || this.outlineOpen()) {
      return null;
    }
    const top = { xCm: 0, yCm: -block.lengthCm / 2 };
    return {
      block,
      bends: (["left", "right"] as const).flatMap((side) => {
        const at = armEnd(block, side);
        return at === null ? [] : [{ side, at }];
      }),
      top: onBlock(block, top),
      turn: onBlock(block, { xCm: 0, yCm: top.yCm - 2.2 * this.labelSize() }),
      corners: CORNERS.map((corner) => ({
        corner,
        key: `${corner.x} ${corner.y}`,
        at: onBlock(block, {
          xCm: (corner.x * block.widthCm) / 2,
          yCm: (corner.y * block.lengthCm) / 2,
        }),
      })),
    };
  });
  protected readonly measures = computed<readonly Measure[]>(() => {
    const block = this.preview() ?? this.chosen();
    return block === null || !this.editable() || this.outlineOpen()
      ? []
      : measuresAround(blockBounds(block), this.othersThan(block), this.room());
  });
  private readonly prefix = `lfd-texture-${(nextLayer += 1)}`;
  protected readonly handleRadius = computed(() => this.labelSize() * 0.5);

  private held: {
    readonly pointerId: number;
    readonly from: PointerSpot;
    readonly at: FloorPoint;
    readonly block: SeatingBlock;
    readonly gesture: Gesture;
    readonly latest: SeatingBlock | null;
  } | null = null;

  protected textureId(texture: SeatingBlockTexture): string {
    return `${this.prefix}-${texture}`;
  }

  private othersThan(block: SeatingBlock): readonly Footprint[] {
    const others = this.blocks().filter(({ number }) => number !== block.number);
    return [...solidFootprints(others), ...this.obstacles()];
  }

  private shapeOf(block: SeatingBlock) {
    const { widthCm, lengthCm, rotationDeg } = block;
    const name = blockName(block);
    // Le nom tient dans l'objet, écrit dans son grand sens, jamais à l'envers.
    const along = Math.max(widthCm, lengthCm);
    const size = Math.min(
      this.labelSize() * 1.2,
      Math.min(widthCm, lengthCm) * 0.7,
      along / (name.length * 0.62),
    );
    const upright = widthCm >= lengthCm ? 0 : 90;
    const seen = (((rotationDeg + upright) % 360) + 360) % 360;
    return {
      block,
      name,
      size,
      path: blockPath(block),
      transform: `translate(${block.xCm} ${block.yCm}) rotate(${rotationDeg})`,
      textTransform: `rotate(${seen > 90 && seen <= 270 ? upright + 180 : upright})`,
      label: `${name}, ${widthCm} sur ${lengthCm} centimètres`,
    };
  }

  protected grab(event: PointerEvent, block: SeatingBlock, gesture: Gesture = "move"): void {
    const at = this.pointAt()(spotOf(event));
    if (!this.editable() || event.button !== 0 || at === null) {
      return;
    }
    this.blockSelected.emit(block.number);
    this.held = {
      pointerId: event.pointerId,
      from: spotOf(event),
      at,
      block,
      gesture,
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
    if (point !== null) {
      const latest = this.played(held.block, held.gesture, held.at, point, this.magnetFor()(event));
      this.held = { ...held, latest };
      this.blockDragged.emit(latest);
    }
  }

  private played(
    block: SeatingBlock,
    gesture: Gesture,
    from: FloorPoint,
    point: FloorPoint,
    reachCm: number,
  ): SeatingBlock {
    if (gesture === "turn") {
      return turnedBlock(block, point, reachCm > 0);
    }
    if (gesture === "left" || gesture === "right") {
      return bentBlock(block, gesture, point, reachCm > 0);
    }
    if (gesture !== "move") {
      return resizedBlock(block, gesture, point, this.room(), reachCm > 0);
    }
    const to = {
      xCm: block.xCm + point.xCm - from.xCm,
      yCm: block.yCm + point.yCm - from.yCm,
    };
    const moved = movedBlock(block, to, this.othersThan(block), this.room(), reachCm);
    this.guides.set(moved.guides);
    return moved.block;
  }

  protected release(event: PointerEvent): void {
    const { held } = this;
    if (held?.pointerId !== event.pointerId) {
      return;
    }
    this.letGo();
    if (held.latest !== null) {
      this.blockMoved.emit(held.latest);
    }
  }

  /** Échap, ou un geste interrompu : tout revient. */
  protected abandon(): void {
    if (this.held !== null) {
      this.letGo();
      this.blockDragged.emit(null);
    }
  }

  private letGo(): void {
    this.held = null;
    this.guides.set([]);
  }

  protected pressKey(event: KeyboardEvent, block: SeatingBlock): void {
    if (!this.editable()) {
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this.blockSelected.emit(block.number);
      return;
    }
    const arrow = ARROWS[event.key];
    if (arrow !== undefined) {
      event.preventDefault();
      const step = event.shiftKey ? BIG_STEP_CM : STEP_CM;
      const to = { xCm: block.xCm + arrow.xCm * step, yCm: block.yCm + arrow.yCm * step };
      this.blockMoved.emit(movedBlock(block, to, [], this.room(), 0).block);
    }
  }
}
