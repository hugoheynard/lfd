import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from "@angular/core";
import type {
  AddSeatingSpacePayload,
  LayOutSeatingSpacePayload,
  MoveSeatingSpacePayload,
  SeatingBlock,
  SeatingDoor,
  SeatingPartition,
  SeatingRoomSetupView,
  SeatingRoomView,
  SeatingTableLayout,
  SeatingTableModelView,
} from "@lfd/backoffice-contracts";
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldDisclosureComponent,
  FoldElementTitleComponent,
  FoldInlineConfirmComponent,
} from "fold-ng";

import { BlockForm } from "../block-form/block-form";
import {
  blockName,
  blockOf,
  curvedBar,
  freed,
  outlined,
  movedBlock,
  newBlock,
  newRound,
  ROUND_BLOCKS,
  solidFootprints,
} from "../model/blocks";
import { withoutNode } from "../model/free-outline";
import { OutlineTools } from "../outline-tools/outline-tools";
import { DoorForm } from "../door-form/door-form";
import { ElementLibrary, type ItemSpot } from "../element-library/element-library";
import {
  FLOOR_ELEMENTS,
  type FloorElement,
  floorElement,
  type SpaceItem,
  spaceShelves,
  tableItems,
  tableOf,
} from "../model/library";
import type { DoorMove } from "../floor-doors/floor-doors";
import { isTyping } from "../focus/is-typing";
import { keepFocus } from "../focus/keep-focus";
import {
  doorName,
  doorOf,
  fittedDoors,
  freeDoor,
  nearestWall,
  NEW_DOOR,
  NEW_EXIT,
} from "../model/doors";
import type { FloorPoint, FloorSize, FloorTable } from "../model/geometry";
import {
  duplicateOf,
  layoutOf,
  newTable,
  openSeatCount,
  overlapWarning,
  placedOf,
  stockWarning,
} from "../model/room-draft";
import { decorWarnings, setupWarnings } from "../model/layout-warnings";
import { seatCountLabel, tableCountLabel } from "../model/placement";
import {
  besideAll,
  comingSpace,
  type FloorSpace,
  landingOf,
  madeFor,
  shifted,
  sizeLabel,
  spaceAt,
  spaceName,
  tablesIn,
} from "../model/spaces";
import { PartitionForm } from "../partition-form/partition-form";
import {
  newPartition,
  partitionOf,
  straightFootprints,
  type WalledRoom,
} from "../model/partitions";
import { SeatingFloor, type SeatToggle, type TableMove } from "../seating-floor/seating-floor";
import { SpaceSetup } from "../space-setup/space-setup";
import { TableForm } from "../table-form/table-form";

export interface TableChange {
  readonly key: string;
  readonly layout: SeatingTableLayout;
}

export interface SpaceMove {
  readonly number: number;
  readonly to: MoveSeatingSpacePayload;
}

export interface SpaceLayout {
  readonly number: number;
  readonly to: LayOutSeatingSpacePayload;
}

/** L'élément choisi, tables à part. */
interface DecorChoice {
  readonly kind: "door" | "partition" | "block" | "space";
  readonly id: number;
}

/** Ce qui change dans le décor, en une seule étape. */
export interface DecorChange {
  readonly doors?: readonly SeatingDoor[];
  readonly partitions?: readonly SeatingPartition[];
  readonly blocks?: readonly SeatingBlock[];
}

/** L'air autour d'un plan dont on déplace les espaces. */
const AIR_CM = 200;
/** Un mur s'aimante de plus loin qu'une table. */
const SPACE_MAGNET = 3;

/** La table choisie : par sa clé, ou par son numéro tant que l'hôte ne l'a pas rendue. */
type Selection = { readonly key: string } | { readonly number: number };

/**
 * **Poser, régler et retirer des tables.** L'hôte tient les tables : un brouillon
 * pour une salle, le serveur pour un plan. Ici, on demande.
 */
@Component({
  selector: "lfd-floor-designer",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BlockForm,
    DoorForm,
    ElementLibrary,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldDisclosureComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
    OutlineTools,
    PartitionForm,
    SeatingFloor,
    SpaceSetup,
    TableForm,
  ],
  templateUrl: "./floor-designer.html",
  styleUrl: "./floor-designer.scss",
  host: {
    "(document:keydown.delete)": "erase($event)",
    "(document:keydown.backspace)": "erase($event)",
    "(document:keydown.escape)": "escape($event)",
    "(document:pointerdown)": "pressing = true",
    "(document:pointerup)": "pressing = false",
    "(document:pointercancel)": "pressing = false",
  },
})
export class FloorDesigner {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Les dimensions de l'espace qu'on dessine ; lues seulement sans `spaces`. */
  readonly widthCm = input(0);
  readonly lengthCm = input(0);
  /** Les espaces d'un plan ; vide : on dessine un seul espace. */
  readonly spaces = input<readonly FloorSpace[]>([]);
  /** Les espaces du lieu, à poser dans le plan. */
  readonly rooms = input<readonly SeatingRoomView[]>([]);
  readonly tables = input.required<readonly FloorTable[]>();
  /** Les clés des tables où quelqu'un est assis : leur espace garde sa mise en place. */
  readonly seated = input<ReadonlySet<string>>(new Set());
  readonly editable = input(false, { transform: booleanAttribute });
  readonly busy = input(false, { transform: booleanAttribute });
  /** Chaque réglage remonte à la saisie, sans bouton. */
  readonly live = input(false, { transform: booleanAttribute });
  /** La bibliothèque du lieu : ce qu'on pose en un clic. */
  readonly models = input<readonly SeatingTableModelView[]>([]);

  readonly doors = input<readonly SeatingDoor[]>([]);
  /** On dessine l'espace lui-même : son décor se pose et se retire, et aucune table. */
  readonly decorates = input(false, { transform: booleanAttribute });
  /** Les mises en place de l'espace qu'on dessine : ce que son décor leur gêne se dit. */
  readonly setups = input<readonly SeatingRoomSetupView[]>([]);
  /** Celle qu'on voit en transparence. */
  readonly shadow = input<readonly SeatingTableLayout[]>([]);

  readonly partitions = input<readonly SeatingPartition[]>([]);
  readonly blocks = input<readonly SeatingBlock[]>([]);

  readonly decorChanged = output<DecorChange>();
  readonly spaceAdded = output<AddSeatingSpacePayload>();
  readonly spaceMoved = output<SpaceMove>();
  readonly spaceLaidOut = output<SpaceLayout>();
  readonly spaceRemoved = output<number>();
  readonly added = output<SeatingTableLayout>();
  readonly changed = output<TableChange>();
  readonly removed = output<string>();

  /** Un bouton de la souris, ou un doigt, est posé. */
  protected pressing = false;
  private readonly selection = signal<Selection | null>(null);
  protected readonly selected = computed(() => {
    const selection = this.selection();
    return selection === null
      ? null
      : (this.tables().find((table) =>
          "key" in selection ? table.key === selection.key : table.number === selection.number,
        ) ?? null);
  });
  protected readonly selectedKey = computed(() => this.selected()?.key ?? null);
  /** Les places de la table choisie, désactivées ou non : le dessin, au clavier. */
  protected readonly seats = computed(() => {
    const table = this.selected();
    return Array.from({ length: table?.seats ?? 0 }, (_, index) => ({
      number: index + 1,
      open: table?.closedSeats.includes(index + 1) !== true,
    }));
  });
  protected readonly taken = computed(() => {
    const key = this.selectedKey();
    return new Set(this.tables().flatMap((table) => (table.key === key ? [] : [table.number])));
  });

  /** L'élément choisi : une porte par son rang, le reste par son numéro. */
  private readonly decor = signal<DecorChoice | null>(null);
  protected readonly blockPreview = signal<SeatingBlock | null>(null);
  protected readonly block = computed(() => {
    const number = this.chosen("block");
    return this.blocks().find((held) => held.number === number) ?? null;
  });
  /** Le contour du bloc choisi se reprend point par point, et le point choisi. */
  protected readonly outlineOpen = signal(false);
  protected readonly node = signal<number | null>(null);
  protected readonly blockName = blockName;
  protected readonly selectedBlock = computed(() => this.block()?.number ?? null);
  protected readonly doorPreview = signal<SeatingDoor | null>(null);
  protected readonly partitionPreview = signal<SeatingPartition | null>(null);
  protected readonly partition = computed(() => {
    const number = this.chosen("partition");
    return this.partitions().find((held) => held.number === number) ?? null;
  });
  protected readonly selectedPartition = computed(() => this.partition()?.number ?? null);
  protected readonly door = computed(() => {
    const index = this.chosen("door");
    const door = index === null ? undefined : this.doors()[index];
    return index === null || door === undefined
      ? null
      : { index, door, name: doorName(door, index) };
  });
  protected readonly selectedDoor = computed(() => this.door()?.index ?? null);

  protected readonly room = computed<WalledRoom>(() => ({
    widthCm: this.widthCm(),
    lengthCm: this.lengthCm(),
    partitions: this.partitions(),
    blocks: this.blocks(),
  }));
  protected readonly space = computed(() => {
    const number = this.chosen("space");
    const space = this.spaces().find((held) => held.number === number);
    if (space === undefined) {
      return null;
    }
    const tables = tablesIn(space, this.spaces(), this.tables());
    return {
      space,
      name: spaceName(space),
      about: `${sizeLabel(space)}, ${tableCountLabel(tables.length)}.`,
      tableCount: tables.length,
      occupied: tables.some(({ key }) => this.seated().has(key)),
      // Dessiné vide, ou retiré du lieu : aucune mise en place à choisir.
      room: this.rooms().find(({ id }) => id === space.roomId) ?? null,
    };
  });
  protected readonly selectedSpace = computed(() => this.space()?.space.number ?? null);
  /** Un même endroit n'est pas deux fois dans la soirée. */
  protected readonly spaceShelves = computed(() => {
    const placed = new Set(this.spaces().map(({ roomId }) => roomId));
    return spaceShelves(this.rooms().filter(({ id }) => !placed.has(id)));
  });
  protected readonly spacePreview = signal<FloorSpace | null>(null);
  /** Un espace en route : le plan recule d'un bout à l'autre du geste, pour lui faire de la place. */
  private readonly coming = signal<SeatingRoomView | null>(null);
  protected readonly air = computed<FloorSize>(() => {
    const room = this.coming();
    if (room !== null) {
      return { widthCm: room.widthCm + AIR_CM, lengthCm: room.lengthCm + AIR_CM };
    }
    const cm = this.spaces().length > 0 && this.canPlace() ? AIR_CM : 0;
    return { widthCm: cm, lengthCm: cm };
  });
  private readonly canPlace = computed(() => this.editable() && this.rooms().length > 0);

  private readonly areas = computed<readonly FloorSpace[]>(() =>
    this.spaces().length > 0
      ? this.spaces()
      : [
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
            partitions: this.partitions(),
            blocks: this.blocks(),
          },
        ],
  );
  /** Chaque espace se juge dans son repère ; à plusieurs, l'alerte dit lequel. */
  private readonly areaWarnings = computed(() =>
    this.areas().flatMap((space) => {
      const tables = tablesIn(space, this.areas(), this.tables()).map((table) =>
        shifted(table, space, -1),
      );
      const prefix = this.areas().length > 1 ? `${spaceName(space)} : ` : "";
      return decorWarnings(space, tables).map((warning) => ({
        ...warning,
        message: prefix + warning.message,
      }));
    }),
  );
  protected readonly warnings = computed(() =>
    [
      overlapWarning(this.tables()),
      stockWarning(this.models(), this.tables()),
      ...this.areaWarnings(),
      ...setupWarnings({ ...this.room(), doors: this.doors() }, this.setups()),
    ]
      .filter((warning) => warning !== null)
      // Une sortie de secours bouchée se lit la première.
      .sort((a, b) => Number(b.severe ?? false) - Number(a.severe ?? false)),
  );
  protected readonly flagged = computed(
    () => new Set(this.warnings().flatMap(({ numbers }) => [...numbers])),
  );
  protected readonly tally = computed(
    () =>
      `${tableCountLabel(this.tables().length)}, ${seatCountLabel(openSeatCount(this.tables()))}.`,
  );
  protected readonly tablePreview = signal<FloorTable | null>(null);
  protected readonly landing = computed(() =>
    [this.doorPreview(), this.partitionPreview(), this.blockPreview(), this.tablePreview()].some(
      (preview) => preview !== null,
    ),
  );
  protected readonly elements = FLOOR_ELEMENTS;
  protected readonly tableShelf = computed(() =>
    tableItems(this.models(), (id) => placedOf(id, this.tables())),
  );
  protected readonly canAct = computed(() => this.editable() && !this.busy());

  private readonly floor = viewChild.required(SeatingFloor);
  private readonly form = viewChild(TableForm);
  /** Le réglage de table saisi et pas encore enregistré ; `null` : rien à perdre. */
  readonly unsaved = computed(() => this.form()?.unsaved() ?? null);

  constructor() {
    keepFocus(
      this.busy,
      () => this.elementOf(".table.selected") ?? this.elementOf("[data-element] button"),
    );
  }

  private elementOf(selector: string): HTMLElement | SVGElement | null {
    return this.host.nativeElement.querySelector<HTMLElement | SVGElement>(selector);
  }

  select(key: string): void {
    this.decor.set(null);
    this.selection.set({ key });
  }

  selectDoor(index: number): void {
    this.choose({ kind: "door", id: index });
  }

  selectPartition(number: number): void {
    this.choose({ kind: "partition", id: number });
  }

  selectSpace(number: number): void {
    this.choose({ kind: "space", id: number });
  }

  selectBlock(number: number): void {
    this.choose({ kind: "block", id: number });
  }

  private choose(choice: DecorChoice): void {
    const held = this.decor();
    // Reprendre le même bloc ne ferme pas son contour.
    if (held?.kind !== choice.kind || held.id !== choice.id) {
      this.openOutline(false);
    }
    this.selection.set(null);
    this.decor.set(choice);
  }

  private chosen(kind: DecorChoice["kind"]): number | null {
    const choice = this.decor();
    return choice?.kind === kind ? choice.id : null;
  }

  /** L'élément se montre là où il se poserait. */
  protected aim({ key, spot }: ItemSpot): void {
    const element = floorElement(key);
    const point = this.floor().landingAt(spot);
    this.clearPreview();
    if (point === null || element === null) {
      return;
    }
    const reach = this.floor().reachOf();
    if (element === "partition") {
      this.partitionPreview.set(newPartition(point, this.room(), reach));
    } else if (element !== "door" && element !== "exit") {
      const drawn = this.drawnBlock(element, point);
      const others = [...solidFootprints(this.blocks()), ...straightFootprints(this.partitions())];
      this.blockPreview.set(movedBlock(drawn, point, others, this.room(), reach).block);
    } else {
      const model = element === "exit" ? NEW_EXIT : NEW_DOOR;
      const at = nearestWall(point, model.widthCm, this.room(), reach);
      this.doorPreview.set({ ...model, ...at });
    }
  }

  private drawnBlock(
    element: Exclude<FloorElement, "door" | "exit" | "partition">,
    at: FloorPoint,
  ): SeatingBlock {
    const [room, blocks] = [this.room(), this.blocks()];
    switch (element) {
      case "ell":
        return newBlock("bar", at, room, blocks, ["right"]);
      case "curve":
        return curvedBar(at, room, blocks);
      case "roundbar":
      case "halfstage":
      case "roundzone":
        return newRound(ROUND_BLOCKS[element], at, room, blocks);
      case "ushape":
        return newBlock("bar", at, room, blocks, ["left", "right"]);
      default:
        return newBlock(element, at, room, blocks);
    }
  }

  protected clearPreview(): void {
    this.doorPreview.set(null);
    this.partitionPreview.set(null);
    this.blockPreview.set(null);
    this.tablePreview.set(null);
  }

  /** Lâché hors du plan, il ne se pose pas. */
  protected drop(dropped: ItemSpot): void {
    this.aim(dropped);
    const [door, partition] = [this.doorPreview(), this.partitionPreview()];
    const block = this.blockPreview();
    this.clearPreview();
    this.addDoor(door);
    this.addPartition(partition);
    this.addBlock(block);
  }

  /** Sans glisser : une porte sur un mur libre, le reste au milieu. */
  protected addElement(key: string): void {
    const element = floorElement(key);
    if (element === null) {
      return;
    }
    const room = this.room();
    const middle = { xCm: room.widthCm / 2, yCm: room.lengthCm / 2 };
    if (element === "door" || element === "exit") {
      this.addDoor(freeDoor(room, this.doors(), element === "exit" ? NEW_EXIT : NEW_DOOR));
    } else if (element === "partition") {
      this.addPartition(newPartition(middle, room));
    } else {
      this.addBlock(this.drawnBlock(element, middle));
    }
  }

  /** @param door `null` : rien à poser. */
  private addDoor(door: SeatingDoor | null): void {
    if (this.canAct() && door !== null) {
      this.decorChanged.emit({ doors: [...this.doors(), door] });
      this.selectDoor(this.doors().length);
    }
  }

  private addPartition(partition: SeatingPartition | null): void {
    if (this.canAct() && partition !== null) {
      this.decorChanged.emit({ partitions: [...this.partitions(), partition] });
      this.selectPartition(partition.number);
    }
  }

  private addBlock(block: SeatingBlock | null): void {
    if (this.canAct() && block !== null) {
      this.decorChanged.emit({ blocks: [...this.blocks(), block] });
      this.selectBlock(block.number);
    }
  }

  protected openOutline(open: boolean): void {
    this.outlineOpen.set(open);
    this.node.set(null);
  }

  /** Un double clic : un bloc droit, en L ou en U devient un contour libre. */
  protected askOutline(block: SeatingBlock): void {
    if (this.canAct() && this.decorates()) {
      if (block.outline.length === 0) {
        this.changeBlock(freed(block));
      }
      this.openOutline(true);
    }
  }

  protected changeBlock(changed: SeatingBlock): void {
    if (this.canAct()) {
      const held = this.block();
      if (held?.number === changed.number) {
        const was = held.outline.length > 0;
        const is = changed.outline.length > 0;
        if (was !== is) {
          this.openOutline(is);
        }
      }
      this.decorChanged.emit({
        blocks: this.blocks().map((held) =>
          held.number === changed.number ? blockOf(changed) : held,
        ),
      });
    }
  }

  private removeNode(): void {
    const [block, node] = [this.block(), this.node()];
    if (block !== null && node !== null) {
      this.changeBlock(outlined(block, withoutNode(block.outline, node)));
      this.node.set(null);
    }
  }

  removeBlock(number: number): void {
    if (this.canAct()) {
      this.decor.set(null);
      this.decorChanged.emit({ blocks: this.blocks().filter((held) => held.number !== number) });
      this.elementOf("[data-element=bar] button")?.focus();
    }
  }

  protected moveDoor({ index, ...spot }: DoorMove): void {
    const door = this.doors()[index];
    if (door !== undefined) {
      this.changeDoor(index, { ...door, ...spot });
    }
  }

  protected changeDoor(index: number, changed: SeatingDoor): void {
    if (this.canAct()) {
      this.decorChanged.emit({
        doors: this.doors().map((door, rank) => (rank === index ? doorOf(changed) : door)),
      });
    }
  }

  /** Ses portes la suivent ; raccourcie, elle les garde entre ses bouts. */
  protected changePartition(changed: SeatingPartition): void {
    this.replacePartitions(
      this.partitions().map((held) =>
        held.number === changed.number ? partitionOf(changed) : held,
      ),
    );
  }

  removeDoor(index: number): void {
    if (this.canAct()) {
      this.decor.set(null);
      this.decorChanged.emit({ doors: this.doors().filter((_, rank) => rank !== index) });
      this.elementOf("[data-element] button")?.focus();
    }
  }

  /** Elle emporte ses portes : une seule étape à annuler. */
  removePartition(number: number): void {
    if (this.canAct()) {
      this.decor.set(null);
      this.replacePartitions(this.partitions().filter((held) => held.number !== number));
      this.elementOf("[data-element=partition] button")?.focus();
    }
  }

  private replacePartitions(partitions: readonly SeatingPartition[]): void {
    if (this.canAct()) {
      const doors = fittedDoors(this.doors(), { ...this.room(), partitions });
      this.decorChanged.emit({ partitions, doors });
    }
  }

  /** L'espace se montre où il se poserait, contre ses voisins. */
  protected aimSpace({ key, spot }: ItemSpot): void {
    const item = this.spaceItem(key);
    const room = item?.room ?? null;
    this.coming.set(room);
    const point = this.floor().landingAt(spot);
    if (item === null || room === null || point === null) {
      this.spacePreview.set(null);
      return;
    }
    const corner = { xCm: point.xCm - room.widthCm / 2, yCm: point.yCm - room.lengthCm / 2 };
    const reach = SPACE_MAGNET * this.floor().reachOf();
    const landing = landingOf(room, corner, this.spaces(), reach);
    this.spacePreview.set(comingSpace(room, item.setupId, landing));
  }

  protected dropSpace(dropped: ItemSpot): void {
    this.aimSpace(dropped);
    const landing = this.spacePreview();
    this.cancelSpace();
    this.insertSpace(this.spaceItem(dropped.key), landing);
  }

  protected cancelSpace(): void {
    this.spacePreview.set(null);
    this.coming.set(null);
  }

  /** Sans glisser : contre le plus à droite. */
  addSpace(key: string): void {
    this.insertSpace(this.spaceItem(key), besideAll(this.spaces()));
  }

  private spaceItem(key: string): SpaceItem | null {
    const items = this.spaceShelves().flatMap((shelf) => shelf.items);
    return items.find((item) => item.key === key) ?? null;
  }

  private insertSpace(item: SpaceItem | null, at: FloorPoint | null): void {
    if (this.canAct() && item !== null && at !== null) {
      const { room, setupId } = item;
      this.spaceAdded.emit({ roomId: room.id, setupId, xCm: at.xCm, yCm: at.yCm });
    }
  }

  protected layOutSpace(number: number, setupId: string | null): void {
    if (this.canAct()) {
      this.spaceLaidOut.emit({ number, to: { setupId } });
    }
  }

  protected moveSpace({ number, xCm, yCm }: FloorSpace): void {
    if (this.canAct()) {
      this.spaceMoved.emit({ number, to: { xCm, yCm } });
    }
  }

  removeSpace(number: number): void {
    if (this.canAct()) {
      this.spaceRemoved.emit(number);
      this.elementOf("[data-element] button")?.focus();
    }
  }

  private tableFrom(key: string): SeatingTableLayout | null {
    const wanted = tableOf(key, this.models());
    return wanted === null
      ? null
      : madeFor(this.areas(), this.tables(), (space, tables) =>
          newTable(wanted.furniture, space, tables, wanted.modelId),
        );
  }

  /** Une table ordinaire ou un modèle, à un endroit libre. */
  addTable(key: string): void {
    this.insert(this.tableFrom(key));
  }

  /** La table se montre là où elle se poserait, alignée comme une autre. */
  protected aimTable({ key, spot }: ItemSpot): void {
    const point = this.floor().landingAt(spot);
    const table = point === null ? null : this.tableFrom(key);
    if (point === null || table === null) {
      this.tablePreview.set(null);
      return;
    }
    const floor = this.floor();
    const held = { ...table, key: "coming" };
    this.tablePreview.set({ ...held, ...floor.alignedTable(held, point, floor.reachOf()).point });
  }

  protected dropTable(dropped: ItemSpot): void {
    this.aimTable(dropped);
    const table = this.tablePreview();
    this.tablePreview.set(null);
    this.insert(table === null ? null : layoutOf(table));
  }

  /** @param at où poser la copie ; `null` : au plus près de l'originale. */
  duplicate(key = this.selectedKey(), at: FloorPoint | null = null): void {
    const table = this.tables().find((held) => held.key === key);
    const home = table === undefined ? null : spaceAt(this.areas(), table);
    const copy =
      table === undefined || home === null
        ? null
        : madeFor([home], this.tables(), (space, tables) =>
            duplicateOf(shifted(table, space, -1), space, tables),
          );
    this.insert(copy === null || at === null ? copy : { ...copy, ...at });
  }

  /** Désactive une place, ou la remet en service ; il en reste toujours une ouverte. */
  toggleSeat({ key, seatNumber }: SeatToggle): void {
    const table = this.tables().find((held) => held.key === key);
    if (!this.canAct() || table === undefined) {
      return;
    }
    const closed = table.closedSeats.includes(seatNumber)
      ? table.closedSeats.filter((seat) => seat !== seatNumber)
      : [...table.closedSeats, seatNumber].sort((a, b) => a - b);
    if (closed.length < table.seats) {
      this.selection.set({ key });
      this.changed.emit({ key, layout: { ...layoutOf(table), closedSeats: closed } });
    }
  }

  private insert(layout: SeatingTableLayout | null): void {
    if (this.canAct() && layout !== null) {
      this.decor.set(null);
      this.selection.set({ number: layout.number });
      this.added.emit(layout);
    }
  }

  protected move({ key, xCm, yCm }: TableMove): void {
    const table = this.tables().find((held) => held.key === key);
    if (this.canAct() && table !== undefined) {
      this.changed.emit({ key, layout: { ...layoutOf(table), xCm, yCm } });
    }
  }

  protected apply(layout: SeatingTableLayout): void {
    const key = this.selectedKey();
    if (this.canAct() && key !== null) {
      this.selection.set({ key });
      this.changed.emit({ key, layout });
    }
  }

  /** Un réglage de table pas encore enregistré garde sa table : on ne le perd pas d'un clic. */
  deselect(): void {
    if (this.unsaved() === null) {
      this.selection.set(null);
      this.decor.set(null);
      this.openOutline(false);
    }
  }

  /** Pendant un glisser, Échap l'abandonne ; sinon il désélectionne. */
  protected escape(event: Event): void {
    if (this.pressing || isTyping(event)) {
      return;
    }
    // Du plus fin au plus large : le point, le contour, puis le bloc.
    if (this.node() !== null) {
      this.node.set(null);
    } else if (this.outlineOpen()) {
      this.openOutline(false);
    } else {
      this.deselect();
    }
  }

  /** Suppr retire ce qui est choisi, sauf pendant qu'on écrit dans un champ. */
  protected erase(event: Event): void {
    if (!this.live() || isTyping(event)) {
      return;
    }
    const index = this.selectedDoor();
    const partition = this.selectedPartition();
    const block = this.selectedBlock();
    if (index !== null) {
      this.removeDoor(index);
    } else if (partition !== null) {
      this.removePartition(partition);
    } else if (this.outlineOpen() && this.node() !== null) {
      this.removeNode();
    } else if (block !== null) {
      this.removeBlock(block);
    } else {
      this.remove();
    }
  }

  remove(): void {
    const key = this.selectedKey();
    if (this.canAct() && key !== null) {
      this.removed.emit(key);
      // Le bouton qu'on vient d'actionner disparaît avec la table.
      this.elementOf("[data-element] button")?.focus();
    }
  }
}
