import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from "@angular/core";
import type { SeatingTableLayout, SeatingTableShape } from "@lfd/backoffice-contracts";
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
} from "fold-ng";

import { centimetresOf, MAX_SEATS, MAX_TABLE_NUMBER, metresOf } from "../model/room-draft";

/** La saisie : des mètres, et des champs qu'on peut laisser vides un instant. */
export interface TableDraft {
  readonly number: number | null;
  readonly shape: SeatingTableShape;
  readonly width: number | null;
  readonly length: number | null;
  readonly rotationDeg: number | null;
  readonly seats: number | null;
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
    FoldListboxComponent,
    FoldNumberInputComponent,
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

  protected readonly shapes = [
    { value: "round" as const, label: "Ronde" },
    { value: "rectangle" as const, label: "Rectangulaire" },
  ];
  protected readonly maxSeats = MAX_SEATS;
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
    this.draft.update((draft) => ({ ...draft, ...change }));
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
  };
}

/** `null` : il manque quelque chose. Une ronde n'a qu'un diamètre, et pas d'angle. */
function layoutFrom(draft: TableDraft, table: SeatingTableLayout): SeatingTableLayout | null {
  const { number, shape, seats } = draft;
  const round = shape === "round";
  const widthCm = centimetresOf(draft.width);
  const lengthCm = round ? widthCm : centimetresOf(draft.length);
  const rotationDeg = round ? 0 : draft.rotationDeg;
  if (
    number === null ||
    seats === null ||
    widthCm === null ||
    lengthCm === null ||
    rotationDeg === null
  ) {
    return null;
  }
  const { xCm, yCm } = table;
  return { number, shape, xCm, yCm, widthCm, lengthCm, rotationDeg, seats };
}

function sameDraft(a: TableDraft, b: TableDraft): boolean {
  return (
    a.number === b.number &&
    a.shape === b.shape &&
    a.width === b.width &&
    a.length === b.length &&
    a.rotationDeg === b.rotationDeg &&
    a.seats === b.seats
  );
}

function sameTable(a: SeatingTableLayout, b: SeatingTableLayout): boolean {
  return (
    a.number === b.number &&
    a.shape === b.shape &&
    a.xCm === b.xCm &&
    a.yCm === b.yCm &&
    a.widthCm === b.widthCm &&
    a.lengthCm === b.lengthCm &&
    a.rotationDeg === b.rotationDeg &&
    a.seats === b.seats
  );
}
