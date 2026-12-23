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
  SeatingDoor,
  SeatingPartition,
  SeatingTableLayout,
  SeatingTableModelView,
  SeatingTableShape,
} from "@lfd/backoffice-contracts";
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldDisclosureComponent,
  FoldElementTitleComponent,
  FoldInlineConfirmComponent,
} from "fold-ng";

import { DoorForm } from "../door-form/door-form";
import {
  type ElementSpot,
  ElementLibrary,
  type FloorElement,
} from "../element-library/element-library";
import type { DoorMove } from "../floor-doors/floor-doors";
import { isTyping } from "../focus/is-typing";
import { keepFocus } from "../focus/keep-focus";
import {
  doorName,
  doorOf,
  doorWarnings,
  fittedDoors,
  freeDoor,
  nearestWall,
  NEW_DOOR,
} from "../model/doors";
import type { FloorPoint, FloorTable } from "../model/geometry";
import {
  duplicateOf,
  layoutOf,
  newTable,
  outsideWarning,
  overlapWarning,
  placedOf,
  stockWarning,
} from "../model/room-draft";
import { seatCountLabel } from "../model/placement";
import { PartitionForm } from "../partition-form/partition-form";
import { newPartition, partitionOf, partitionWarnings, type WalledRoom } from "../model/partitions";
import { SeatingFloor, type SeatToggle, type TableMove } from "../seating-floor/seating-floor";
import { TableForm } from "../table-form/table-form";

export interface TableChange {
  readonly key: string;
  readonly layout: SeatingTableLayout;
}

/** Ce qui change dans les murs, en une seule étape. */
export interface DecorChange {
  readonly doors?: readonly SeatingDoor[];
  readonly partitions?: readonly SeatingPartition[];
}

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
    DoorForm,
    ElementLibrary,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldDisclosureComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
    PartitionForm,
    SeatingFloor,
    TableForm,
  ],
  templateUrl: "./floor-designer.html",
  styleUrl: "./floor-designer.scss",
  host: {
    "(document:keydown.delete)": "erase($event)",
    "(document:keydown.backspace)": "erase($event)",
  },
})
export class FloorDesigner {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly widthCm = input.required<number>();
  readonly lengthCm = input.required<number>();
  readonly tables = input.required<readonly FloorTable[]>();
  readonly editable = input(false, { transform: booleanAttribute });
  readonly busy = input(false, { transform: booleanAttribute });
  /** Chaque réglage remonte à la saisie, sans bouton. */
  readonly live = input(false, { transform: booleanAttribute });
  /** La bibliothèque du lieu : ce qu'on pose en un clic. */
  readonly models = input<readonly SeatingTableModelView[]>([]);

  readonly doors = input<readonly SeatingDoor[]>([]);
  /** On dessine l'espace lui-même : portes et cloisons se posent, se glissent et se retirent. */
  readonly decorates = input(false, { transform: booleanAttribute });

  readonly partitions = input<readonly SeatingPartition[]>([]);

  readonly decorChanged = output<DecorChange>();
  readonly added = output<SeatingTableLayout>();
  readonly changed = output<TableChange>();
  readonly removed = output<string>();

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

  /** Le rang de la porte choisie. */
  private readonly doorIndex = signal<number | null>(null);
  private readonly partitionNumber = signal<number | null>(null);
  protected readonly doorPreview = signal<SeatingDoor | null>(null);
  protected readonly partitionPreview = signal<SeatingPartition | null>(null);
  protected readonly partition = computed(
    () => this.partitions().find(({ number }) => number === this.partitionNumber()) ?? null,
  );
  protected readonly selectedPartition = computed(() => this.partition()?.number ?? null);
  protected readonly door = computed(() => {
    const index = this.doorIndex();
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
  }));
  protected readonly warnings = computed(() =>
    [
      overlapWarning(this.tables()),
      outsideWarning(this.tables(), this.room()),
      stockWarning(this.models(), this.tables()),
      ...partitionWarnings(this.tables(), this.room()),
      ...doorWarnings(this.doors(), this.tables(), this.room()),
    ].filter((warning) => warning !== null),
  );
  protected readonly flagged = computed(
    () => new Set(this.warnings().flatMap(({ numbers }) => [...numbers])),
  );
  protected readonly seatCount = computed(() =>
    this.tables().reduce((sum, { seats, closedSeats }) => sum + seats - closedSeats.length, 0),
  );
  protected readonly shelf = computed(() =>
    this.models().map((model) => {
      const placed = placedOf(model.id, this.tables());
      const stock = model.stock === null ? "" : ` · ${placed} sur ${model.stock}`;
      return { model, label: `${model.name} · ${seatCountLabel(model.seats)}${stock}` };
    }),
  );
  protected readonly canAct = computed(() => this.editable() && !this.busy());

  private readonly floor = viewChild.required(SeatingFloor);
  private readonly form = viewChild(TableForm);
  /** Le réglage de table saisi et pas encore enregistré ; `null` : rien à perdre. */
  readonly unsaved = computed(() => this.form()?.unsaved() ?? null);

  constructor() {
    keepFocus(this.busy, () => this.elementOf(".table.selected") ?? this.elementOf("[data-add]"));
  }

  private elementOf(selector: string): HTMLElement | SVGElement | null {
    return this.host.nativeElement.querySelector<HTMLElement | SVGElement>(selector);
  }

  select(key: string): void {
    this.doorIndex.set(null);
    this.partitionNumber.set(null);
    this.selection.set({ key });
  }

  selectDoor(index: number): void {
    this.selection.set(null);
    this.partitionNumber.set(null);
    this.doorIndex.set(index);
  }

  selectPartition(number: number): void {
    this.selection.set(null);
    this.doorIndex.set(null);
    this.partitionNumber.set(number);
  }

  /** L'élément se montre là où il se poserait. */
  protected aim({ element, spot }: ElementSpot): void {
    const point = this.floor().landingAt(spot);
    this.clearPreview();
    if (point === null) {
      return;
    }
    const reach = this.floor().reachOf();
    if (element === "partition") {
      this.partitionPreview.set(newPartition(point, this.room(), reach));
    } else {
      const at = nearestWall(point, NEW_DOOR.widthCm, this.room(), reach);
      this.doorPreview.set({ ...NEW_DOOR, ...at });
    }
  }

  protected clearPreview(): void {
    this.doorPreview.set(null);
    this.partitionPreview.set(null);
  }

  /** Lâché hors du plan, il ne se pose pas. */
  protected drop(dropped: ElementSpot): void {
    this.aim(dropped);
    const [door, partition] = [this.doorPreview(), this.partitionPreview()];
    this.clearPreview();
    this.addDoor(door);
    this.addPartition(partition);
  }

  /** Sans glisser : une porte sur un mur libre, une cloison au milieu. */
  protected addElement(element: FloorElement): void {
    const room = this.room();
    if (element === "partition") {
      const middle = { xCm: room.widthCm / 2, yCm: room.lengthCm / 2 };
      this.addPartition(newPartition(middle, room));
    } else {
      this.addDoor(freeDoor(room, this.doors()));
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
      this.doorIndex.set(null);
      this.decorChanged.emit({ doors: this.doors().filter((_, rank) => rank !== index) });
      this.elementOf("[data-element] button")?.focus();
    }
  }

  /** Elle emporte ses portes : une seule étape à annuler. */
  removePartition(number: number): void {
    if (this.canAct()) {
      this.partitionNumber.set(null);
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

  /** Une table ordinaire. */
  add(furniture: SeatingTableShape): void {
    this.insert(newTable(furniture, this.room(), this.tables()));
  }

  addModel(model: SeatingTableModelView): void {
    this.insert(newTable(model, this.room(), this.tables(), model.id));
  }

  /** @param at où poser la copie ; `null` : au plus près de l'originale. */
  duplicate(key = this.selectedKey(), at: FloorPoint | null = null): void {
    const table = this.tables().find((held) => held.key === key);
    const copy = table === undefined ? null : duplicateOf(table, this.room(), this.tables());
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
      this.doorIndex.set(null);
      this.partitionNumber.set(null);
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

  /** Suppr retire ce qui est choisi, sauf pendant qu'on écrit dans un champ. */
  protected erase(event: Event): void {
    if (!this.live() || isTyping(event)) {
      return;
    }
    const index = this.selectedDoor();
    const partition = this.selectedPartition();
    if (index !== null) {
      this.removeDoor(index);
    } else if (partition !== null) {
      this.removePartition(partition);
    } else {
      this.remove();
    }
  }

  remove(): void {
    const key = this.selectedKey();
    if (this.canAct() && key !== null) {
      this.removed.emit(key);
      // Le bouton qu'on vient d'actionner disparaît avec la table.
      this.elementOf("[data-add]")?.focus();
    }
  }
}
