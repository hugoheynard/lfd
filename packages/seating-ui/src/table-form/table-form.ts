import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from "@angular/core";
import type { SeatingTableLayout } from "@lfd/backoffice-contracts";
import { FoldButtonComponent, FoldCalloutComponent, FoldNumberInputComponent } from "fold-ng";

import {
  type FurnitureDraft,
  FurnitureFields,
  furnitureFrom,
} from "../furniture-fields/furniture-fields";
import { layoutOf, MAX_TABLE_NUMBER, metresOf } from "../model/room-draft";
import { evenSizes, sectionsFrom } from "../model/table-sections";
import { TableSectionsField } from "../table-sections-field/table-sections-field";

/** La saisie : des mètres, et des champs qu'on peut laisser vides un instant. */
export interface TableDraft extends FurnitureDraft {
  readonly number: number | null;
  readonly rotationDeg: number | null;
  /** Les places de chaque partie ; vide : d'un seul tenant. */
  readonly parts: readonly number[];
}

/**
 * **Les réglages d'une table.** `live` : chaque saisie valide remonte tout de
 * suite, pour un dessin qu'on enregistre d'un bloc. Sinon, un bouton : l'hôte
 * envoie chaque réglage au serveur, un seul envoi par table.
 */
@Component({
  selector: "lfd-table-form",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldNumberInputComponent,
    FurnitureFields,
    TableSectionsField,
  ],
  templateUrl: "./table-form.html",
  styleUrl: "./table-form.scss",
})
export class TableForm {
  readonly table = input.required<SeatingTableLayout>();
  /** Les numéros des autres tables. */
  readonly taken = input<ReadonlySet<number>>(new Set());
  readonly live = input(false, { transform: booleanAttribute });
  readonly editable = input(false, { transform: booleanAttribute });
  readonly busy = input(false, { transform: booleanAttribute });

  readonly changed = output<SeatingTableLayout>();

  protected readonly maxNumber = MAX_TABLE_NUMBER;

  /** Une relecture qui ne change rien à la table garde la saisie en cours. */
  private readonly saved = computed(() => this.table(), { equal: sameTable });
  /** Déplacer la table ne touche à aucun champ : la saisie reste. */
  private readonly savedDraft = computed(() => draftOf(this.saved()), { equal: sameDraft });
  readonly draft = linkedSignal(() => this.savedDraft());

  protected readonly numberTaken = computed(() => this.taken().has(this.draft().number ?? 0));
  private readonly layout = computed(() =>
    this.numberTaken() ? null : layoutFrom(this.draft(), this.saved()),
  );
  readonly canApply = computed(() => {
    const layout = this.layout();
    return this.editable() && !this.busy() && layout !== null && !sameTable(layout, this.saved());
  });

  /** La saisie que quitter perdrait, même encore impossible à enregistrer ; sinon `null`. */
  readonly unsaved = computed<TableDraft | null>(() => {
    const layout = this.layout();
    const changed =
      layout === null
        ? !sameDraft(this.draft(), this.savedDraft())
        : !sameTable(layout, this.saved());
    return this.editable() && !this.live() && changed ? this.draft() : null;
  });

  set(change: Partial<TableDraft>): void {
    this.draft.update((draft) => {
      const next = { ...draft, ...change };
      // Un autre nombre de places se repartage entre les mêmes parties.
      const resplit =
        change.seats !== undefined && change.parts === undefined && next.parts.length > 1;
      const parts = Math.min(next.parts.length, next.seats ?? 0);
      return resplit && parts > 0
        ? { ...next, parts: parts === 1 ? [] : evenSizes(next.seats ?? 0, parts) }
        : next;
    });
    if (this.live()) {
      this.apply();
    }
  }

  apply(): void {
    const layout = this.layout();
    if (this.canApply() && layout !== null) {
      this.changed.emit(layout);
    }
  }
}

function draftOf(table: SeatingTableLayout): TableDraft {
  return {
    number: table.number,
    shape: table.shape,
    width: metresOf(table.widthCm),
    length: metresOf(table.lengthCm),
    rotationDeg: table.rotationDeg,
    seats: table.seats,
    arrangement: table.arrangement,
    parts: table.sections.map((seats) => seats.length),
  };
}

/** `null` : il manque quelque chose. Une ronde n'a pas d'angle. */
function layoutFrom(draft: TableDraft, table: SeatingTableLayout): SeatingTableLayout | null {
  const { number, parts } = draft;
  const furniture = furnitureFrom(draft);
  const rotationDeg = draft.shape === "round" ? 0 : draft.rotationDeg;
  const sections = furniture === null ? null : sectionsFrom(furniture, parts);
  if (number === null || furniture === null || rotationDeg === null || sections === null) {
    return null;
  }
  const { xCm, yCm } = table;
  // Une place retirée n'est plus désactivée : elle n'existe plus.
  const closedSeats = table.closedSeats.filter((seat) => seat <= furniture.seats);
  // D'autres dimensions, un autre meuble : il ne vient plus de la bibliothèque.
  const same =
    furniture.shape === table.shape &&
    furniture.widthCm === table.widthCm &&
    furniture.lengthCm === table.lengthCm;
  const modelId = same ? table.modelId : null;
  return { number, xCm, yCm, rotationDeg, ...furniture, sections, closedSeats, modelId };
}

function sameDraft(a: TableDraft, b: TableDraft): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function sameTable(a: SeatingTableLayout, b: SeatingTableLayout): boolean {
  return JSON.stringify(layoutOf(a)) === JSON.stringify(layoutOf(b));
}
