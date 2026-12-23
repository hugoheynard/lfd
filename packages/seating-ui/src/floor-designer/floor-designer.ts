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

import { keepFocus } from "../focus/keep-focus";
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
import { SeatingFloor, type SeatToggle, type TableMove } from "../seating-floor/seating-floor";
import { TableForm } from "../table-form/table-form";

export interface TableChange {
  readonly key: string;
  readonly layout: SeatingTableLayout;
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
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldDisclosureComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
    SeatingFloor,
    TableForm,
  ],
  templateUrl: "./floor-designer.html",
  styleUrl: "./floor-designer.scss",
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

  private readonly room = computed(() => ({
    widthCm: this.widthCm(),
    lengthCm: this.lengthCm(),
  }));
  protected readonly warnings = computed(() =>
    [
      overlapWarning(this.tables()),
      outsideWarning(this.tables(), this.room()),
      stockWarning(this.models(), this.tables()),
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
    this.selection.set({ key });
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

  remove(): void {
    const key = this.selectedKey();
    if (this.canAct() && key !== null) {
      this.removed.emit(key);
      // Le bouton qu'on vient d'actionner disparaît avec la table.
      this.elementOf("[data-add]")?.focus();
    }
  }
}
