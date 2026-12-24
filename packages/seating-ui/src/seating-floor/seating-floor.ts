import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  DestroyRef,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from "@angular/core";
import type {
  SeatingBlock,
  SeatingDoor,
  SeatingPartition,
  SeatingTableLayout,
} from "@lfd/backoffice-contracts";
import { FoldButtonIconComponent } from "fold-ng";

import {
  type Chair,
  CHAIR_CM,
  chairsOf,
  type FloorPoint,
  type FloorSize,
  type FloorTable,
  openChairsOf,
  pointInRoom,
} from "../model/geometry";
import { type DropTarget, dropTargetAt } from "../model/drop-target";
import { type Occupant, seatKey } from "../model/placement";
import { type DrawnSection, drawnSections, sectionName, sectionOf } from "../model/table-sections";
import { FloorBlocks } from "../floor-blocks/floor-blocks";
import { FloorSpaces } from "../floor-spaces/floor-spaces";
import {
  alignedIn,
  type FloorSpace,
  frameOf,
  measuresIn,
  nearestSpace,
  shifted,
  steppedTo,
  tablesIn,
} from "../model/spaces";
import { FloorPartitions } from "../floor-partitions/floor-partitions";
import { straightFootprints, type WalledRoom } from "../model/partitions";
import { FloorScale } from "../floor-guides/floor-scale";
import { FloorGuides } from "../floor-guides/floor-guides";
import type { Aligned, Guide } from "../model/alignment";
import { type DoorMove, FloorDoors } from "../floor-doors/floor-doors";
import { hasMoved, type PointerSpot, spotOf } from "../pointer-drag/pointer-drag";

/** Dessiner : les tables bougent. Placer : les convives bougent. */
export type FloorMode = "draw" | "place";
export type FloorLabels = "initials" | "names";

export interface TableMove extends FloorPoint {
  readonly key: string;
}

/** Une copie demandée ; `at` nul : au plus près de l'originale. */
export interface TableCopy {
  readonly key: string;
  readonly at: FloorPoint | null;
}

export interface SeatToggle {
  readonly key: string;
  readonly seatNumber: number;
}

export interface GuestDrop extends DropTarget {
  readonly guestRef: string;
}

interface DrawnChair extends Chair {
  readonly occupant: Occupant | null;
  readonly aimed: boolean;
  readonly section: number | null;
  readonly closed: boolean;
}

interface DrawnTable {
  /** Les parties d'une table découpée, celle qu'un dépôt vise signalée. */
  readonly sections: readonly (DrawnSection & { readonly aimed: boolean })[];
  /** Un long numéro s'écrit plus petit. */
  readonly numberSize: number;
  readonly table: FloorTable;
  readonly chairs: readonly DrawnChair[];
  readonly aimed: boolean;
  readonly celebration: string | null;
  readonly label: string;
}

type Grab =
  | {
      readonly kind: "table";
      readonly table: FloorTable;
      readonly offset: FloorPoint;
      /** Alt était tenu : on pose une copie, l'originale ne bouge pas. */
      readonly copies: boolean;
    }
  | { readonly kind: "guest"; readonly occupant: Occupant; readonly tableKey: string };

interface Held {
  readonly pointerId: number;
  readonly from: PointerSpot;
  readonly grab: Grab;
}

/** L'air autour des murs, pour une chaise qui dépasse. */
const PADDING_CM = 60;
/** Le quadrillage : un carreau vaut un mètre. */
const GRID_CM = 100;
/** À la souris, une table s'aligne sur ce pas. */
const SNAP_CM = 5;
/** L'aimant : si près d'un alignement, en pixels, la table s'y pose. */
const MAGNET_PX = 8;
const MIN_LABEL_CM = 22;
/** Ce qui se choisit ou s'attrape ; le reste du dessin est du vide. */
const OBJECTS =
  "[data-table], [data-seat], [data-space-tag], [data-door], [data-partition], [data-block], .handle";
const STEP_CM = 10;
const BIG_STEP_CM = 50;
/** Le silence après lequel un déplacement au clavier part. */
const QUIET_MS = 500;
/** La salle prend toute la largeur du cadre ; en dessous, sa longueur y tient aussi. */
const FULL_WIDTH = 100;
const ZOOMS = [25, 50, 75, FULL_WIDTH, 150, 200, 300] as const;
/** La plus petite cible qu'un doigt atteint sans hésiter, en pixels. */
const TOUCH_TARGET_PX = 44;
/** Le doigt posé si longtemps sans bouger demande une copie. */
const LONG_PRESS_MS = 600;
/** Près du bord, un glisser fait défiler la salle agrandie. */
const EDGE_PX = 40;
const EDGE_STEP_PX = 16;

const ARROWS: Readonly<Record<string, FloorPoint>> = {
  ArrowLeft: { xCm: -1, yCm: 0 },
  ArrowRight: { xCm: 1, yCm: 0 },
  ArrowUp: { xCm: 0, yCm: -1 },
  ArrowDown: { xCm: 0, yCm: 1 },
};

/**
 * **La salle, à l'échelle.** Elle montre et dit ce qu'on y a fait ; elle
 * n'enregistre rien. Une position en cours de déplacement vit ici jusqu'à ce que
 * l'hôte rende des tables neuves, acceptées ou non.
 */
@Component({
  selector: "lfd-seating-floor",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FloorBlocks,
    FloorDoors,
    FloorGuides,
    FloorPartitions,
    FloorSpaces,
    FoldButtonIconComponent,
  ],
  templateUrl: "./seating-floor.html",
  styleUrl: "./seating-floor.scss",
  providers: [FloorScale],
  host: {
    "(document:keydown.alt)": "watchAlt($event)",
    "(document:keyup.alt)": "copying.set(false)",
    "(window:blur)": "copying.set(false)",
  },
})
export class SeatingFloor {
  /** Les dimensions de l'espace qu'on dessine ; lues seulement sans `spaces`. */
  readonly widthCm = input(0);
  readonly lengthCm = input(0);
  /** Les espaces d'un plan, chacun avec son décor ; vide : on dessine un seul espace. */
  readonly spaces = input<readonly FloorSpace[]>([]);
  readonly selectedSpace = input<number | null>(null);
  readonly spacePreview = input<FloorSpace | null>(null);
  /** L'air voulu de chaque côté du plan, au moins celui d'une chaise : de quoi y poser un espace. */
  readonly air = input<FloorSize>({ widthCm: 0, lengthCm: 0 });
  readonly tables = input.required<readonly FloorTable[]>();
  /** Des tables à voir en transparence, sous le reste : elles ne se choisissent pas. */
  readonly shadow = input<readonly SeatingTableLayout[]>([]);
  readonly mode = input.required<FloorMode>();
  /** Sans lui, on regarde et on choisit une table, rien ne bouge. */
  readonly editable = input(false, { transform: booleanAttribute });
  readonly occupants = input<ReadonlyMap<string, Occupant>>(new Map());
  readonly labels = input<FloorLabels>("initials");
  readonly selectedKey = input<string | null>(null);
  /** Les numéros des tables à signaler ; l'hôte dit pourquoi en toutes lettres. */
  readonly flagged = input<ReadonlySet<number>>(new Set());
  /** Ce qu'on fête, par clé de table. */
  readonly celebrating = input<ReadonlyMap<string, string>>(new Map());
  readonly label = input("L’espace");
  /** La table qu'on amène de la bibliothèque, là où elle se poserait. */
  readonly tablePreview = input<FloorTable | null>(null);
  /** Les portes, dans les murs ; elles ne bougent que si l'hôte l'a dit. */
  readonly doors = input<readonly SeatingDoor[]>([]);
  readonly decorEditable = input(false, { transform: booleanAttribute });
  readonly selectedDoor = input<number | null>(null);
  readonly doorPreview = input<SeatingDoor | null>(null);
  readonly partitions = input<readonly SeatingPartition[]>([]);
  readonly selectedPartition = input<number | null>(null);
  readonly partitionPreview = input<SeatingPartition | null>(null);
  readonly blocks = input<readonly SeatingBlock[]>([]);
  readonly selectedBlock = input<number | null>(null);
  readonly blockPreview = input<SeatingBlock | null>(null);
  readonly outlineOpen = input(false, { transform: booleanAttribute });
  readonly selectedNode = input<number | null>(null);

  readonly spaceSelected = output<number>();
  readonly spaceMoved = output<FloorSpace>();
  readonly doorSelected = output<number>();
  readonly partitionSelected = output<number>();
  readonly partitionMoved = output<SeatingPartition>();
  readonly blockSelected = output<number>();
  readonly blockMoved = output<SeatingBlock>();
  readonly nodeSelected = output<number>();
  readonly outlineAsked = output<SeatingBlock>();
  readonly doorMoved = output<DoorMove>();
  readonly tableSelected = output<string>();
  /** Un appui dans le vide : plus rien n'est choisi. */
  readonly cleared = output();
  readonly tableMoved = output<TableMove>();
  readonly guestDropped = output<GuestDrop>();
  /** Alt + clic, ou un appui long au doigt : la table à copier. */
  readonly duplicateAsked = output<TableCopy>();
  /** Une chaise cliquée en dessinant : à désactiver, ou à remettre en service. */
  readonly seatToggled = output<SeatToggle>();

  private readonly canvas = viewChild.required<ElementRef<SVGSVGElement>>("canvas");
  private readonly viewport = viewChild.required<ElementRef<HTMLElement>>("viewport");

  protected readonly sectionName = sectionName;
  protected readonly chairRadius = CHAIR_CM / 2;
  private readonly scale = inject(FloorScale);
  private readonly canvasWidthPx = signal<number | null>(null);
  /** La largeur du cadre sur un écran tactile ; `null` : à la souris, ou pas encore mesurée. */
  private readonly touchWidthPx = signal<number | null>(null);
  /** Le zoom qui donne à une chaise la taille d'un doigt. */
  private readonly touchZoom = computed(() => {
    const width = this.touchWidthPx();
    return width === null
      ? FULL_WIDTH
      : Math.max(
          FULL_WIDTH,
          Math.ceil((FULL_WIDTH * TOUCH_TARGET_PX * this.view().width) / (CHAIR_CM * width)),
        );
  });
  private readonly zooms = computed(() =>
    [...new Set([...ZOOMS, this.touchZoom()])].sort((a, b) => a - b),
  );
  /** `null` : personne n'a touché au zoom, il suit l'écran. */
  private readonly chosenZoom = signal<number | null>(null);
  protected readonly zoom = computed(() => this.chosenZoom() ?? this.touchZoom());
  protected readonly closer = computed(
    () => this.zooms().find((zoom) => zoom > this.zoom()) ?? null,
  );
  protected readonly wider = computed(
    () =>
      this.zooms()
        .filter((zoom) => zoom < this.zoom())
        .at(-1) ?? null,
  );

  private readonly moving = linkedSignal<readonly FloorTable[], TableMove | null>({
    source: () => this.tables(),
    computation: () => null,
  });
  /** Les alignements suivis pendant le glisser. */
  protected readonly guides = signal<readonly Guide[]>([]);
  /** Un grand espace se dessine plus petit : noms et cotes y grandissent d'autant. */
  protected readonly labelSize = computed(() =>
    Math.max(MIN_LABEL_CM, Math.max(this.frame().widthCm, this.frame().lengthCm) / 45),
  );
  /** Ce qui sépare la table choisie, ou la copie qu'on pose, des murs et de ses voisines. */
  protected readonly measures = computed(() => {
    if (!this.canCopy()) {
      return [];
    }
    const copy = this.coming();
    const shown = this.shown();
    const key = this.moving()?.key ?? this.selectedKey();
    const table = copy ?? shown.find((held) => held.key === key);
    const others = copy === null ? shown.filter((held) => held.key !== key) : shown;
    const space = table === undefined ? null : nearestSpace(this.areas(), table);
    return table === undefined || space === null ? [] : measuresIn(space, table, others);
  });
  private readonly aim = signal<DropTarget | null>(null);
  protected readonly ghost = signal<(FloorPoint & { readonly initials: string }) | null>(null);
  /** La copie qu'on promène avant de la poser. */
  protected readonly copy = signal<FloorTable | null>(null);
  protected readonly shadows = computed(() =>
    this.shadow().map((table) => ({ table, chairs: openChairsOf(table) })),
  );
  protected readonly coming = computed(() => this.copy() ?? this.tablePreview());
  protected readonly shownGuides = computed(() => {
    const table = this.tablePreview();
    return table === null ? this.guides() : this.alignedTable(table, table, this.reachOf()).guides;
  });
  /** Alt est tenu : le curseur dit qu'on copiera. */
  protected readonly copying = signal(false);
  private held: Held | null = null;
  private dragging = false;
  private quiet: ReturnType<typeof setTimeout> | undefined;
  private longPress: ReturnType<typeof setTimeout> | undefined;
  /** Ce geste a déjà copié la table : le clic qui le suit ne choisit pas l'originale. */
  private copied = false;

  /** Pendant un glisser il ne bouge pas : le dessin fuirait sous le pointeur. */
  private readonly frame = computed(() =>
    this.spaces().length === 0
      ? { xCm: 0, yCm: 0, widthCm: this.widthCm(), lengthCm: this.lengthCm() }
      : frameOf(this.spaces()),
  );
  private readonly view = computed(() => {
    const { xCm, yCm, widthCm, lengthCm } = this.frame();
    const { air, labelSize } = { air: this.air(), labelSize: this.labelSize() };
    const least = this.spaces().length === 0 ? PADDING_CM : Math.max(PADDING_CM, 2.2 * labelSize);
    const [across, down] = [Math.max(air.widthCm, least), Math.max(air.lengthCm, least)];
    return {
      x: xCm - across,
      y: yCm - down,
      width: widthCm + 2 * across,
      height: lengthCm + 2 * down,
    };
  });
  /** L'espace qu'on déplace, le temps que l'hôte rende le plan : ses tables le suivent. */
  protected readonly draggedSpace = linkedSignal<readonly FloorSpace[], FloorSpace | null>({
    source: () => this.spaces(),
    computation: () => null,
  });
  /** Les sols où une table peut être. */
  private readonly areas = computed<readonly FloorSpace[]>(() => {
    const dragged = this.draggedSpace();
    return this.spaces().length === 0
      ? [
          {
            number: 0,
            name: "",
            roomId: null,
            setupId: null,
            xCm: 0,
            yCm: 0,
            widthCm: this.widthCm(),
            lengthCm: this.lengthCm(),
            doors: this.doors(),
            partitions: this.room().partitions ?? [],
            blocks: this.shownBlocks(),
          },
        ]
      : this.spaces().map((space) => (space.number === dragged?.number ? dragged : space));
  });
  /** La cloison qu'on déplace, le temps que l'hôte la rende. */
  protected readonly draggedPartition = linkedSignal<
    readonly SeatingPartition[],
    SeatingPartition | null
  >({ source: () => this.partitions(), computation: () => null });
  protected readonly draggedBlock = linkedSignal<readonly SeatingBlock[], SeatingBlock | null>({
    source: () => this.blocks(),
    computation: () => null,
  });
  protected readonly shownBlocks = computed(() => {
    const dragged = this.draggedBlock();
    return this.blocks().map((held) => (held.number === dragged?.number ? dragged : held));
  });
  protected readonly room = computed<WalledRoom>(() => {
    const dragged = this.draggedPartition();
    return {
      widthCm: this.widthCm(),
      lengthCm: this.lengthCm(),
      partitions: this.partitions().map((held) =>
        held.number === dragged?.number ? dragged : held,
      ),
    };
  });
  protected readonly walls = computed(() => straightFootprints(this.room().partitions ?? []));
  protected readonly viewBox = computed(() => {
    const { x, y, width, height } = this.view();
    return `${x} ${y} ${width} ${height}`;
  });
  protected readonly grid = computed(() => {
    const columns = linesUpTo(this.widthCm()).map((x) => `M${x} 0V${this.lengthCm()}`);
    const rows = linesUpTo(this.lengthCm()).map((y) => `M0 ${y}H${this.widthCm()}`);
    return [...columns, ...rows].join("");
  });

  /** Les tables là où elles sont à l'instant, déplacement en cours compris. */
  private readonly shown = computed(() => {
    const move = this.moving();
    const space = this.draggedSpace();
    const from = this.spaces().find(({ number }) => number === space?.number);
    const carried = new Set(from === undefined ? [] : tablesIn(from, this.spaces(), this.tables()));
    return this.tables().map((table) => {
      if (table.key === move?.key) {
        return { ...table, xCm: move.xCm, yCm: move.yCm };
      }
      return space !== null && from !== undefined && carried.has(table)
        ? shifted(shifted(table, from, -1), space)
        : table;
    });
  });

  protected readonly drawn = computed<readonly DrawnTable[]>(() => {
    const aim = this.aim();
    const occupants = this.occupants();
    return this.shown().map((table) => {
      const aimed = aim?.tableKey === table.key;
      const chairs = chairsOf(table).map((chair) => ({
        ...chair,
        occupant: occupants.get(seatKey(table.key, chair.number)) ?? null,
        aimed: aimed && aim.seatNumber === chair.number,
        section: sectionOf(table.sections, chair.number),
        closed: table.closedSeats.includes(chair.number),
      }));
      const celebration = this.celebrating().get(table.key) ?? null;
      const sections = drawnSections(table).map((section) => ({
        ...section,
        aimed: aimed && aim.sectionNumber === section.number,
      }));
      return {
        table,
        chairs,
        sections,
        aimed: aimed && aim.sectionNumber === null,
        numberSize: numberSizeOf(table, sections.length),
        celebration,
        label: this.nameOf(table, chairs, celebration),
      };
    });
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => {
      clearTimeout(this.quiet);
      clearTimeout(this.longPress);
    });
    afterNextRender(() => {
      this.followTouchScreen(destroyRef);
      this.followScale(destroyRef);
    });
    effect(() => {
      const width = this.canvasWidthPx();
      this.scale.cmPerPx.set(width === null ? null : this.view().width / width);
    });
  }

  /** Mesure le dessin à l'écran : au zoom, à la fenêtre, aux panneaux qui s'ouvrent. */
  private followScale(destroyRef: DestroyRef): void {
    const { nativeElement } = this.canvas();
    const measure = (): void => {
      const { width } = nativeElement.getBoundingClientRect();
      this.canvasWidthPx.set(width === 0 ? null : width);
    };
    measure();
    if (typeof ResizeObserver === "function") {
      const observer = new ResizeObserver(measure);
      observer.observe(nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    }
  }

  /** Une tablette qu'on tourne garde des chaises à la taille d'un doigt. */
  private followTouchScreen(destroyRef: DestroyRef): void {
    if (typeof matchMedia !== "function" || !matchMedia("(pointer: coarse)").matches) {
      return;
    }
    const { nativeElement } = this.viewport();
    const measure = (): void => {
      const width = nativeElement.clientWidth;
      this.touchWidthPx.set(width === 0 ? null : width);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nativeElement);
    destroyRef.onDestroy(() => observer.disconnect());
  }

  private nameOf(
    table: FloorTable,
    chairs: readonly DrawnChair[],
    celebration: string | null,
  ): string {
    const taken = chairs.filter(({ occupant }) => occupant !== null).length;
    const open = table.seats - table.closedSeats.length;
    const shape = table.shape === "round" ? "ronde" : "rectangulaire";
    const parts = [
      `Table ${table.number}`,
      shape,
      this.mode() === "place" ? `${taken} places prises sur ${open}` : `${open} places`,
    ];
    return [
      ...parts,
      ...(table.closedSeats.length === 0
        ? []
        : [`places désactivées : ${table.closedSeats.join(", ")}`]),
      ...(table.sections.length === 0 ? [] : [`découpée en ${table.sections.length} parties`]),
      ...(celebration === null ? [] : [`on y fête : ${celebration}`]),
      ...(this.flagged().has(table.number) ? ["à vérifier"] : []),
    ].join(", ");
  }

  protected transformOf({ xCm, yCm }: FloorPoint, rotationDeg = 0): string {
    return `translate(${xCm} ${yCm}) rotate(${rotationDeg})`;
  }

  protected pressVoid({ target }: PointerEvent): void {
    if (target instanceof Element && target.closest(OBJECTS) === null) {
      this.cleared.emit();
    }
  }

  protected zoomTo(zoom: number | null): void {
    if (zoom !== null) {
      this.chosenZoom.set(zoom);
    }
  }

  /** Ce qu'un dépôt venu de la liste viserait ici ; `null` : hors de toute table. */
  targetAt(spot: PointerSpot): DropTarget | null {
    const point = this.sees(spot) ? this.pointAt(spot) : null;
    return point === null ? null : dropTargetAt(this.tables(), point);
  }

  /** Une table qu'on amène s'aligne comme une table qu'on déplace. */
  alignedTable(table: FloorTable, to: FloorPoint, reachCm: number): Aligned {
    return this.aligned(table, to, this.tables(), reachCm);
  }

  /** Dans l'espace visé, ou le plus proche. */
  private aligned(
    table: FloorTable,
    to: FloorPoint,
    others: readonly FloorTable[],
    reachCm: number,
  ): Aligned {
    const space = nearestSpace(this.areas(), to);
    return space === null
      ? { point: to, guides: [] }
      : alignedIn(space, table, to, others, reachCm);
  }

  /** L'aimant d'un élément qu'on amène, sans l'événement qui le porte. */
  reachOf(): number {
    const { width } = this.canvas().nativeElement.getBoundingClientRect();
    return width === 0 ? 0 : (MAGNET_PX * this.view().width) / width;
  }

  /** Où un élément de la bibliothèque se poserait ; `null` : hors du dessin. */
  landingAt(spot: PointerSpot): FloorPoint | null {
    this.scrollNear(spot);
    return this.sees(spot) ? this.pointAt(spot) : null;
  }

  protected readonly followPointer = (spot: PointerSpot): FloorPoint | null => {
    this.scrollNear(spot);
    return this.pointAt(spot);
  };

  private sees({ clientX, clientY }: PointerSpot): boolean {
    const { left, right, top, bottom } = this.viewport().nativeElement.getBoundingClientRect();
    return clientX >= left && clientX <= right && clientY >= top && clientY <= bottom;
  }

  /** Montre ce qu'un dépôt viserait ; `null` : plus rien. */
  aimAt(spot: PointerSpot | null): void {
    if (spot !== null) {
      this.scrollNear(spot);
    }
    this.aim.set(spot === null ? null : this.targetAt(spot));
  }

  /** Agrandie, la salle dépasse son cadre : un dépôt doit pouvoir atteindre le reste. */
  private scrollNear({ clientX, clientY }: PointerSpot): void {
    const { nativeElement } = this.viewport();
    const { left, right, top, bottom } = nativeElement.getBoundingClientRect();
    if (clientX >= left && clientX <= right && clientY >= top && clientY <= bottom) {
      nativeElement.scrollLeft += edgeStep(clientX, left, right);
      nativeElement.scrollTop += edgeStep(clientY, top, bottom);
    }
  }

  private pointAt({ clientX, clientY }: PointerSpot): FloorPoint | null {
    const box = this.canvas().nativeElement.getBoundingClientRect();
    return pointInRoom(box, this.view(), clientX, clientY);
  }

  /** La portée de l'aimant sur le plan, au zoom du moment ; ⌘ ou Ctrl tenu le coupe. */
  protected readonly magnetFor = (event: PointerEvent): number => {
    return event.metaKey || event.ctrlKey ? 0 : this.reachOf();
  };

  protected grabTable(event: PointerEvent, table: FloorTable): void {
    // Un déplacement au clavier encore en attente part avant qu'on en commence un autre.
    this.settle();
    this.copied = false;
    const copies = event.altKey && this.canCopy();
    if (!copies) {
      this.tableSelected.emit(table.key);
    }
    if (event.pointerType === "touch" && this.canCopy()) {
      this.longPress = setTimeout(() => this.askCopy(table, null), LONG_PRESS_MS);
    }
    const point = this.pointAt(event);
    if (this.mode() === "draw" && point !== null) {
      this.grab(event, {
        kind: "table",
        table,
        copies,
        offset: { xCm: point.xCm - table.xCm, yCm: point.yCm - table.yCm },
      });
    }
  }

  private canCopy(): boolean {
    return this.mode() === "draw" && this.editable();
  }

  private askCopy({ key }: FloorTable, at: FloorPoint | null): void {
    this.letGo();
    this.copied = true;
    this.duplicateAsked.emit({ key, at });
  }

  /** Le pointeur sait qu'Alt est tenu même quand le clavier parle à une autre fenêtre. */
  protected watchAlt(event: Event): void {
    const held = (event instanceof MouseEvent || event instanceof KeyboardEvent) && event.altKey;
    this.copying.set(held && this.canCopy());
  }

  /** Dessiner : une chaise cliquée se désactive, ou revient. */
  protected clickChair(event: Event, table: FloorTable, seatNumber: number): void {
    if (this.canCopy()) {
      event.stopPropagation();
      this.seatToggled.emit({ key: table.key, seatNumber });
    }
  }

  /** Le clic d'un lecteur d'écran choisit la table ; celui qui finit une copie, non. */
  protected clickTable(table: FloorTable): void {
    if (!this.copied) {
      this.tableSelected.emit(table.key);
    }
    this.copied = false;
  }

  /** Au doigt, l'appui long ouvrirait le menu du navigateur par-dessus la copie. */
  protected holdMenu(event: Event): void {
    if (this.copied || this.held !== null) {
      event.preventDefault();
    }
  }

  protected grabChair(event: PointerEvent, table: FloorTable, occupant: Occupant | null): void {
    this.tableSelected.emit(table.key);
    if (this.mode() === "place" && occupant !== null) {
      this.grab(event, { kind: "guest", occupant, tableKey: table.key });
    }
  }

  private grab(event: PointerEvent, grab: Grab): void {
    if (this.editable() && event.button === 0) {
      this.held = { pointerId: event.pointerId, from: spotOf(event), grab };
      this.dragging = false;
      this.canvas().nativeElement.setPointerCapture?.(event.pointerId);
    }
  }

  protected drag(event: PointerEvent): void {
    const { held } = this;
    if (held?.pointerId !== event.pointerId) {
      return;
    }
    // Un geste vient de partir : la salle va être relue, on ne la bouge plus.
    if (!this.editable()) {
      this.abandon();
      return;
    }
    if (!this.dragging) {
      if (!hasMoved(held.from, event)) {
        return;
      }
      this.dragging = true;
      clearTimeout(this.longPress);
    }
    if (held.grab.kind === "table") {
      this.scrollNear(event);
    } else {
      this.aimAt(event);
    }
    // Lu après le défilement : la salle a pu glisser sous le doigt.
    const point = this.pointAt(event);
    if (point === null) {
      return;
    }
    if (held.grab.kind === "table") {
      const { table, offset, copies } = held.grab;
      const to = {
        xCm: snapped(point.xCm - offset.xCm),
        yCm: snapped(point.yCm - offset.yCm),
      };
      // Une copie s'aligne aussi sur son originale.
      const others = this.tables().filter((other) => copies || other.key !== table.key);
      const aligned = this.aligned(table, to, others, this.magnetFor(event));
      this.guides.set(aligned.guides);
      if (copies) {
        this.copy.set({ ...table, ...aligned.point });
      } else {
        this.moving.set({ key: table.key, ...aligned.point });
      }
    } else {
      this.ghost.set({ ...point, initials: held.grab.occupant.initials });
    }
  }

  protected release(event: PointerEvent): void {
    const { held, dragging } = this;
    if (held?.pointerId !== event.pointerId) {
      return;
    }
    const target = held.grab.kind === "guest" ? this.targetAt(event) : null;
    const copy = this.copy();
    this.letGo();
    if (held.grab.kind === "table" && held.grab.copies) {
      this.askCopy(held.grab.table, copy === null ? null : { xCm: copy.xCm, yCm: copy.yCm });
      return;
    }
    if (!dragging) {
      return;
    }
    if (held.grab.kind === "table") {
      this.settle();
    } else if (target !== null && !this.staysPut(held.grab, target)) {
      this.guestDropped.emit({ guestRef: held.grab.occupant.guestRef, ...target });
    }
  }

  /** Relâché au milieu de sa propre table, ou sur sa chaise : rien à envoyer. */
  private staysPut(grab: Extract<Grab, { kind: "guest" }>, target: DropTarget): boolean {
    if (target.tableKey !== grab.tableKey) {
      return false;
    }
    if (target.seatNumber === null) {
      return target.sectionNumber === this.sectionOfGuest(grab);
    }
    const seated = this.occupants().get(seatKey(target.tableKey, target.seatNumber));
    return seated?.guestRef === grab.occupant.guestRef;
  }

  private sectionOfGuest({ occupant, tableKey }: Extract<Grab, { kind: "guest" }>): number | null {
    const table = this.tables().find(({ key }) => key === tableKey);
    const seat = Array.from({ length: table?.seats ?? 0 }, (_, index) => index + 1).find(
      (number) => this.occupants().get(seatKey(tableKey, number))?.guestRef === occupant.guestRef,
    );
    return table === undefined || seat === undefined ? null : sectionOf(table.sections, seat);
  }

  /** Échap, ou un geste interrompu par le système : tout revient. */
  protected abandon(): void {
    if (this.held !== null || this.moving() !== null) {
      clearTimeout(this.quiet);
      this.letGo();
      this.moving.set(null);
    }
  }

  private letGo(): void {
    this.guides.set([]);
    clearTimeout(this.longPress);
    this.held = null;
    this.dragging = false;
    this.ghost.set(null);
    this.copy.set(null);
    this.aim.set(null);
  }

  protected pressKey(event: KeyboardEvent, table: FloorTable): void {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this.tableSelected.emit(table.key);
      return;
    }
    const arrow = ARROWS[event.key];
    if (arrow === undefined || this.mode() !== "draw" || !this.editable()) {
      return;
    }
    event.preventDefault();
    clearTimeout(this.quiet);
    const step = event.shiftKey ? BIG_STEP_CM : STEP_CM;
    const move = this.moving();
    const from = move?.key === table.key ? move : table;
    this.moveTo(table, from, {
      xCm: from.xCm + arrow.xCm * step,
      yCm: from.yCm + arrow.yCm * step,
    });
  }

  /** Plusieurs appuis ne font qu'un déplacement : il part quand les flèches se taisent. */
  protected releaseKey(event: KeyboardEvent): void {
    if (ARROWS[event.key] !== undefined) {
      this.quiet = setTimeout(() => this.settle(), QUIET_MS);
    }
  }

  private moveTo(table: FloorTable, from: FloorPoint, point: FloorPoint): void {
    this.moving.set({ key: table.key, ...steppedTo(this.areas(), table, from, point) });
  }

  protected settle(): void {
    clearTimeout(this.quiet);
    const move = this.moving();
    const table = this.tables().find(({ key }) => key === move?.key);
    if (this.held !== null || move === null || table === undefined) {
      return;
    }
    if (move.xCm === table.xCm && move.yCm === table.yCm) {
      this.moving.set(null);
    } else {
      this.tableMoved.emit(move);
    }
  }
}

/** 40 centimètres de haut, sauf si le numéro déborderait de la table, ou de sa partie. */
function numberSizeOf(table: FloorTable, parts: number): number {
  const text = String(table.number).length + (parts > 0 ? 2 : 0);
  const long = Math.max(table.widthCm, table.lengthCm) / Math.max(parts, 1);
  const room = Math.min(Math.min(table.widthCm, table.lengthCm) * 1.4, long);
  return Math.max(12, Math.min(40, room / (text * 0.65)));
}

function edgeStep(at: number, low: number, high: number): number {
  if (at - low < EDGE_PX) {
    return -EDGE_STEP_PX;
  }
  return high - at < EDGE_PX ? EDGE_STEP_PX : 0;
}

function snapped(value: number): number {
  return Math.round(value / SNAP_CM) * SNAP_CM;
}

function linesUpTo(sizeCm: number): readonly number[] {
  return Array.from({ length: Math.floor(sizeCm / GRID_CM) }, (_, index) => (index + 1) * GRID_CM);
}
