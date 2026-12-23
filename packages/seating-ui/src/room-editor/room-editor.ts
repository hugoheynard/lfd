import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from "@angular/core";
import type { SeatingTableLayout, SeatingTableModelView } from "@lfd/backoffice-contracts";
import { FoldButtonComponent, FoldInputComponent, FoldNumberInputComponent } from "fold-ng";

import { FloorDesigner, type TableChange } from "../floor-designer/floor-designer";
import type { FloorTable } from "../model/geometry";
import {
  centimetresOf,
  hasDuplicateNumber,
  layoutOf,
  metresOf,
  type RoomDrawing,
} from "../model/room-draft";

export interface RoomDraft {
  readonly name: string;
  readonly maxAttendance: number | null;
  /** En mètres ; `null` pendant la saisie. */
  readonly width: number | null;
  readonly length: number | null;
  readonly tables: readonly FloorTable[];
}

/** Une salle neuve, le temps qu'on saisisse la vraie taille. */
const NEW_ROOM: RoomDrawing = {
  name: "",
  maxAttendance: null,
  widthCm: 1500,
  lengthCm: 1000,
  tables: [],
};

/**
 * **Dessiner une salle** : sa taille, puis ses tables. Tout est un brouillon
 * jusqu'à « Enregistrer », et remonte d'un bloc. Un refus n'efface rien : le
 * brouillon ne repart du serveur que si la salle a changé là-bas.
 */
@Component({
  selector: "lfd-room-editor",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FloorDesigner, FoldButtonComponent, FoldInputComponent, FoldNumberInputComponent],
  templateUrl: "./room-editor.html",
  styleUrl: "./room-editor.scss",
})
export class RoomEditor {
  /** `null` : une salle neuve. */
  readonly room = input<RoomDrawing | null>(null);
  readonly editable = input(false, { transform: booleanAttribute });
  readonly busy = input(false, { transform: booleanAttribute });

  /** La bibliothèque du lieu. */
  readonly models = input<readonly SeatingTableModelView[]>([]);

  readonly saved = output<RoomDrawing>();

  private readonly held = computed(() => drawingOf(this.room() ?? NEW_ROOM), {
    equal: sameDrawing,
  });
  readonly draft = linkedSignal<RoomDrawing, RoomDraft>({
    source: () => this.held(),
    computation: draftOf,
  });
  private nextKey = 0;

  /** La dernière taille lisible : la salle ne disparaît pas pendant qu'on tape. */
  protected readonly size = linkedSignal<
    { readonly widthCm: number | null; readonly lengthCm: number | null },
    { readonly widthCm: number; readonly lengthCm: number }
  >({
    source: () => ({
      widthCm: centimetresOf(this.draft().width),
      lengthCm: centimetresOf(this.draft().length),
    }),
    computation: ({ widthCm, lengthCm }, previous) => ({
      widthCm: widthCm ?? previous?.value.widthCm ?? NEW_ROOM.widthCm,
      lengthCm: lengthCm ?? previous?.value.lengthCm ?? NEW_ROOM.lengthCm,
    }),
  });

  private readonly drawing = computed<RoomDrawing | null>(() => {
    const { name, maxAttendance, width, length, tables } = this.draft();
    const widthCm = centimetresOf(width);
    const lengthCm = centimetresOf(length);
    return name.trim() === "" || widthCm === null || lengthCm === null || hasDuplicateNumber(tables)
      ? null
      : { name: name.trim(), maxAttendance, widthCm, lengthCm, tables: tables.map(layoutOf) };
  });
  /** Quitter perdrait quelque chose, même un dessin encore impossible à enregistrer. */
  readonly dirty = computed(() => {
    const drawing = this.drawing();
    return drawing === null
      ? !sameDraft(this.draft(), draftOf(this.held()))
      : !sameDrawing(drawing, this.held());
  });
  readonly canSave = computed(
    () => this.editable() && !this.busy() && this.dirty() && this.drawing() !== null,
  );

  set(change: Partial<RoomDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  add(layout: SeatingTableLayout): void {
    this.nextKey += 1;
    this.set({ tables: [...this.draft().tables, { ...layout, key: `new-${this.nextKey}` }] });
  }

  change({ key, layout }: TableChange): void {
    this.set({
      tables: this.draft().tables.map((table) => (table.key === key ? { ...layout, key } : table)),
    });
  }

  remove(key: string): void {
    this.set({ tables: this.draft().tables.filter((table) => table.key !== key) });
  }

  save(): void {
    const drawing = this.drawing();
    if (this.canSave() && drawing !== null) {
      this.saved.emit(drawing);
    }
  }
}

function drawingOf({ name, maxAttendance, widthCm, lengthCm, tables }: RoomDrawing): RoomDrawing {
  return { name, maxAttendance, widthCm, lengthCm, tables: tables.map(layoutOf) };
}

function draftOf({ name, maxAttendance, widthCm, lengthCm, tables }: RoomDrawing): RoomDraft {
  return {
    name,
    maxAttendance,
    width: metresOf(widthCm),
    length: metresOf(lengthCm),
    tables: tables.map((table) => ({ ...table, key: `held-${table.number}` })),
  };
}

/** L'ordre des tables ne compte pas : le serveur les rend triées par numéro. */
function sameDrawing(a: RoomDrawing, b: RoomDrawing): boolean {
  return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
}

function sameDraft(a: RoomDraft, b: RoomDraft): boolean {
  const plain = ({ name, maxAttendance, width, length, tables }: RoomDraft): string =>
    JSON.stringify({ name, maxAttendance, width, length, tables: tables.map(layoutOf) });
  return plain(a) === plain(b);
}

function sorted({ name, maxAttendance, widthCm, lengthCm, tables }: RoomDrawing): RoomDrawing {
  return {
    name,
    maxAttendance,
    widthCm,
    lengthCm,
    tables: [...tables].sort((a, b) => a.number - b.number),
  };
}
