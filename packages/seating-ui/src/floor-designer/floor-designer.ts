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
import type { SeatingTableLayout, SeatingTableShape } from "@lfd/backoffice-contracts";
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldElementTitleComponent,
  FoldInlineConfirmComponent,
} from "fold-ng";

import { keepFocus } from "../focus/keep-focus";
import type { FloorTable } from "../model/geometry";
import { duplicateOf, newTable, outsideWarning, overlapWarning } from "../model/room-draft";
import { SeatingFloor, type TableMove } from "../seating-floor/seating-floor";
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
  protected readonly taken = computed(() => {
    const key = this.selectedKey();
    return new Set(this.tables().flatMap((table) => (table.key === key ? [] : [table.number])));
  });

  private readonly room = computed(() => ({
    widthCm: this.widthCm(),
    lengthCm: this.lengthCm(),
  }));
  protected readonly warnings = computed(() =>
    [overlapWarning(this.tables()), outsideWarning(this.tables(), this.room())].filter(
      (warning) => warning !== null,
    ),
  );
  protected readonly flagged = computed(
    () => new Set(this.warnings().flatMap(({ numbers }) => [...numbers])),
  );
  protected readonly seatCount = computed(() =>
    this.tables().reduce((sum, { seats }) => sum + seats, 0),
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

  add(shape: SeatingTableShape): void {
    this.insert(newTable(shape, this.room(), this.tables()));
  }

  duplicate(): void {
    const table = this.selected();
    if (table !== null) {
      this.insert(duplicateOf(table, this.room(), this.tables()));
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

/** Les champs du contrat, sans la clé d'écran. */
export function layoutOf(table: SeatingTableLayout): SeatingTableLayout {
  const { number, shape, xCm, yCm, widthCm, lengthCm, rotationDeg, seats } = table;
  return { number, shape, xCm, yCm, widthCm, lengthCm, rotationDeg, seats };
}
