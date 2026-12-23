import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from "@angular/core";
import type {
  SeatingBlock,
  SeatingDoor,
  SeatingPartition,
  SeatingTableLayout,
  SeatingTableModelView,
} from "@lfd/backoffice-contracts";
import {
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldInputComponent,
  FoldNumberInputComponent,
} from "fold-ng";

import { FloorDesigner, type TableChange } from "../floor-designer/floor-designer";
import { blockOf } from "../model/blocks";
import { partitionOf } from "../model/partitions";
import { isTyping } from "../focus/is-typing";
import { doorOf } from "../model/doors";
import { type DraftHistory, redone, startedAt, stepped, undone } from "../model/draft-history";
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
  readonly doors: readonly SeatingDoor[];
  readonly partitions: readonly SeatingPartition[];
  readonly blocks: readonly SeatingBlock[];
  readonly tables: readonly FloorTable[];
}

/** Une salle neuve, le temps qu'on saisisse la vraie taille. */
const NEW_ROOM: RoomDrawing = {
  name: "",
  maxAttendance: null,
  widthCm: 1500,
  lengthCm: 1000,
  doors: [],
  partitions: [],
  blocks: [],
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
  imports: [
    FloorDesigner,
    FoldButtonComponent,
    FoldButtonIconComponent,
    FoldInputComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: "./room-editor.html",
  styleUrl: "./room-editor.scss",
  host: { "(document:keydown)": "pressShortcut($event)" },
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
  /** Repart de zéro quand la salle change au serveur : on n'annule pas un enregistrement. */
  private readonly history = linkedSignal<RoomDrawing, DraftHistory<RoomDraft>>({
    source: () => this.held(),
    computation: (drawing) => startedAt(draftOf(drawing)),
  });
  readonly draft = computed(() => this.history().present);
  readonly canUndo = computed(() => this.canAct() && this.history().past.length > 0);
  readonly canRedo = computed(() => this.canAct() && this.history().future.length > 0);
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
    const { name, maxAttendance, width, length, doors, partitions, blocks, tables } = this.draft();
    const widthCm = centimetresOf(width);
    const lengthCm = centimetresOf(length);
    return name.trim() === "" || widthCm === null || lengthCm === null || hasDuplicateNumber(tables)
      ? null
      : {
          name: name.trim(),
          maxAttendance,
          widthCm,
          lengthCm,
          doors: doors.map(trimmed),
          blocks: blocks.map((block) => ({ ...blockOf(block), name: block.name.trim() })),
          partitions: partitions.map(partitionOf),
          tables: tables.map(layoutOf),
        };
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

  private canAct(): boolean {
    return this.editable() && !this.busy();
  }

  set(change: Partial<RoomDraft>): void {
    this.history.update((history) =>
      stepped(history, { ...history.present, ...change }, typedField(change)),
    );
  }

  undo(): void {
    if (this.canUndo()) {
      this.history.update(undone);
    }
  }

  redo(): void {
    if (this.canRedo()) {
      this.history.update(redone);
    }
  }

  /** ⌘Z ou Ctrl+Z, avec Maj pour rétablir ; dans un champ, c'est le champ qui annule. */
  protected pressShortcut(event: KeyboardEvent): void {
    const key = event.key.toLowerCase();
    if (!(event.metaKey || event.ctrlKey) || isTyping(event) || (key !== "z" && key !== "y")) {
      return;
    }
    event.preventDefault();
    if (key === "y" || event.shiftKey) {
      this.redo();
    } else {
      this.undo();
    }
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

/** Un champ qu'on tape ; un geste sur le plan est toujours une étape à lui seul. */
function typedField(change: Partial<RoomDraft>): string | null {
  const [field, ...others] = Object.keys(change);
  return field === undefined ||
    others.length > 0 ||
    field === "tables" ||
    field === "doors" ||
    field === "partitions" ||
    field === "blocks"
    ? null
    : field;
}

function drawingOf({
  name,
  maxAttendance,
  widthCm,
  lengthCm,
  doors,
  partitions,
  blocks,
  tables,
}: RoomDrawing): RoomDrawing {
  return {
    name,
    maxAttendance,
    widthCm,
    lengthCm,
    doors: doors.map(doorOf),
    blocks: blocks.map(blockOf),
    partitions: partitions.map(partitionOf),
    tables: tables.map(layoutOf),
  };
}

function draftOf({
  name,
  maxAttendance,
  widthCm,
  lengthCm,
  doors,
  partitions,
  blocks,
  tables,
}: RoomDrawing): RoomDraft {
  return {
    name,
    maxAttendance,
    width: metresOf(widthCm),
    length: metresOf(lengthCm),
    doors: doors.map(doorOf),
    blocks: blocks.map(blockOf),
    partitions: partitions.map(partitionOf),
    tables: tables.map((table) => ({ ...table, key: `held-${table.number}` })),
  };
}

/** L'ordre des tables ne compte pas : le serveur les rend triées par numéro. */
function sameDrawing(a: RoomDrawing, b: RoomDrawing): boolean {
  return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
}

function sameDraft(a: RoomDraft, b: RoomDraft): boolean {
  const plain = ({
    name,
    maxAttendance,
    width,
    length,
    doors,
    partitions,
    blocks,
    tables,
  }: RoomDraft): string =>
    JSON.stringify({
      name,
      maxAttendance,
      width,
      length,
      doors,
      partitions,
      blocks,
      tables: tables.map(layoutOf),
    });
  return plain(a) === plain(b);
}

function sorted({
  name,
  maxAttendance,
  widthCm,
  lengthCm,
  doors,
  partitions,
  blocks,
  tables,
}: RoomDrawing): RoomDrawing {
  return {
    name,
    maxAttendance,
    widthCm,
    lengthCm,
    doors,
    partitions,
    blocks,
    tables: [...tables].sort((a, b) => a.number - b.number),
  };
}

/** Le serveur rogne le nom : sans cela, l'espace enregistré se lirait comme modifié. */
function trimmed(door: SeatingDoor): SeatingDoor {
  return { ...doorOf(door), name: door.name.trim() };
}
