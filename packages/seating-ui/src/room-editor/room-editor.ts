import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  signal,
} from "@angular/core";
import type {
  SeatingBlock,
  SeatingDoor,
  SeatingPartition,
  SeatingRoomSetupView,
} from "@lfd/backoffice-contracts";
import { FoldInputComponent, FoldListboxComponent, FoldNumberInputComponent } from "fold-ng";

import { DraftActions } from "../draft-actions/draft-actions";
import { FloorDesigner } from "../floor-designer/floor-designer";
import { blockOf } from "../model/blocks";
import { doorOf } from "../model/doors";
import { EditedDraft } from "../model/edited-draft";
import { partitionOf } from "../model/partitions";
import { centimetresOf, metresOf, type RoomDrawing } from "../model/room-draft";

export interface RoomDraft {
  readonly name: string;
  readonly maxAttendance: number | null;
  /** En mètres ; `null` pendant la saisie. */
  readonly width: number | null;
  readonly length: number | null;
  readonly doors: readonly SeatingDoor[];
  readonly partitions: readonly SeatingPartition[];
  readonly blocks: readonly SeatingBlock[];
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
};

/** Le choix « ne montrer aucune table ». */
const NO_SETUP = "none";

/**
 * **Dessiner la structure d'un espace** : sa taille, sa jauge, son décor. Les tables sont
 * dans ses mises en place ; elles se montrent en transparence, et ce que le décor leur gêne
 * se dit pour toutes. Tout est un brouillon jusqu'à « Enregistrer », et remonte d'un bloc.
 */
@Component({
  selector: "lfd-room-editor",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DraftActions,
    FloorDesigner,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: "./room-editor.html",
  styleUrl: "./room-editor.scss",
  host: { "(document:keydown)": "edited.pressShortcut($event)" },
})
export class RoomEditor {
  /** `null` : une salle neuve. */
  readonly room = input<RoomDrawing | null>(null);
  /** Ses mises en place en service : on les voit, on ne les change pas. */
  readonly setups = input<readonly SeatingRoomSetupView[]>([]);
  readonly editable = input(false, { transform: booleanAttribute });
  readonly busy = input(false, { transform: booleanAttribute });

  readonly saved = output<RoomDrawing>();

  protected readonly edited = new EditedDraft<RoomDrawing, RoomDraft>({
    held: computed(() => drawingOf(this.room() ?? NEW_ROOM), { equal: sameDrawing }),
    editable: this.editable,
    busy: this.busy,
    draftOf,
    drawingOf: drawnFrom,
    sameDrawing,
    sameDraft: (a, b) => JSON.stringify(a) === JSON.stringify(b),
    typed: ["name", "maxAttendance", "width", "length"],
  });
  readonly draft = this.edited.present;
  readonly canUndo = this.edited.canUndo;
  readonly canRedo = this.edited.canRedo;
  readonly dirty = this.edited.dirty;
  readonly canSave = this.edited.canSave;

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

  protected readonly NO_SETUP = NO_SETUP;
  readonly shownId = signal(NO_SETUP);
  protected readonly shownSetup = computed(
    () => this.setups().find(({ id }) => id === this.shownId()) ?? null,
  );
  protected readonly shownOptions = computed(() => [
    { value: NO_SETUP, label: "Aucune table" },
    ...this.setups().map(({ id, name }) => ({ value: id, label: name })),
  ]);

  set(change: Partial<RoomDraft>): void {
    this.edited.set(change);
  }

  undo(): void {
    this.edited.undo();
  }

  redo(): void {
    this.edited.redo();
  }

  save(): void {
    const drawing = this.edited.drawing();
    if (this.canSave() && drawing !== null) {
      this.saved.emit(drawing);
    }
  }
}

/** `null` : il manque un nom ou une taille. */
function drawnFrom({ width, length, ...draft }: RoomDraft): RoomDrawing | null {
  const name = draft.name.trim();
  const widthCm = centimetresOf(width);
  const lengthCm = centimetresOf(length);
  if (name === "" || widthCm === null || lengthCm === null) {
    return null;
  }
  // Le serveur rogne les noms : sans cela, l'espace enregistré se lirait comme modifié.
  return drawingOf({
    ...draft,
    name,
    widthCm,
    lengthCm,
    doors: draft.doors.map((door) => ({ ...door, name: door.name.trim() })),
    blocks: draft.blocks.map((block) => ({ ...block, name: block.name.trim() })),
  });
}

/** Les champs du dessin seulement, dans un ordre fixe : ils se comparent et s'envoient. */
function drawingOf(room: RoomDrawing): RoomDrawing {
  return {
    name: room.name,
    maxAttendance: room.maxAttendance,
    widthCm: room.widthCm,
    lengthCm: room.lengthCm,
    doors: room.doors.map(doorOf),
    partitions: room.partitions.map(partitionOf),
    blocks: room.blocks.map(blockOf),
  };
}

function draftOf(room: RoomDrawing): RoomDraft {
  const { name, maxAttendance, widthCm, lengthCm, doors, partitions, blocks } = room;
  return {
    name,
    maxAttendance,
    width: metresOf(widthCm),
    length: metresOf(lengthCm),
    doors,
    partitions,
    blocks,
  };
}

function sameDrawing(a: RoomDrawing, b: RoomDrawing): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
