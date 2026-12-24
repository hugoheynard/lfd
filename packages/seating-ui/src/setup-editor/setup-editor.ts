import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from "@angular/core";
import type { SeatingTableLayout, SeatingTableModelView } from "@lfd/backoffice-contracts";
import { FoldInputComponent } from "fold-ng";

import { DraftActions } from "../draft-actions/draft-actions";
import { FloorDesigner, type TableChange } from "../floor-designer/floor-designer";
import { EditedDraft } from "../model/edited-draft";
import type { FloorTable } from "../model/geometry";
import {
  hasDuplicateNumber,
  layoutOf,
  type RoomDrawing,
  type SetupDrawing,
} from "../model/room-draft";

export interface SetupDraft {
  readonly name: string;
  readonly tables: readonly FloorTable[];
}

const NEW_SETUP: SetupDrawing = { name: "", tables: [] };

/**
 * **Poser les tables d'une mise en place** dans son espace, dont le décor se voit et ne se
 * change pas. Un brouillon jusqu'à « Enregistrer », comme la structure de l'espace.
 */
@Component({
  selector: "lfd-setup-editor",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DraftActions, FloorDesigner, FoldInputComponent],
  templateUrl: "./setup-editor.html",
  styleUrl: "./setup-editor.scss",
  host: { "(document:keydown)": "edited.pressShortcut($event)" },
})
export class SetupEditor {
  readonly room = input.required<RoomDrawing>();
  /** `null` : une mise en place neuve. */
  readonly setup = input<SetupDrawing | null>(null);
  /** De quoi partir pour une neuve ; elle reste à enregistrer. */
  readonly copied = input<SetupDrawing | null>(null);
  /** La bibliothèque du lieu. */
  readonly models = input<readonly SeatingTableModelView[]>([]);
  readonly editable = input(false, { transform: booleanAttribute });
  readonly busy = input(false, { transform: booleanAttribute });

  readonly saved = output<SetupDrawing>();

  private readonly held = computed(() => drawingOf(this.setup() ?? NEW_SETUP), {
    equal: sameDrawing,
  });
  private readonly start = computed(
    () => {
      const copied = this.setup() === null ? this.copied() : null;
      return copied === null ? this.held() : drawingOf(copied);
    },
    { equal: sameDrawing },
  );
  protected readonly edited = new EditedDraft<SetupDrawing, SetupDraft>({
    held: this.held,
    start: this.start,
    editable: this.editable,
    busy: this.busy,
    draftOf,
    drawingOf: drawnFrom,
    sameDrawing,
    sameDraft: (a, b) => sameDrawing(drawingOf(a), drawingOf(b)),
    typed: ["name"],
  });
  readonly draft = this.edited.present;
  readonly canUndo = this.edited.canUndo;
  readonly canRedo = this.edited.canRedo;
  readonly dirty = this.edited.dirty;
  readonly canSave = this.edited.canSave;
  private nextKey = 0;

  set(change: Partial<SetupDraft>): void {
    this.edited.set(change);
  }

  undo(): void {
    this.edited.undo();
  }

  redo(): void {
    this.edited.redo();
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
    const drawing = this.edited.drawing();
    if (this.canSave() && drawing !== null) {
      this.saved.emit(drawing);
    }
  }
}

/** `null` : sans nom, ou deux tables au même numéro. */
function drawnFrom({ name, tables }: SetupDraft): SetupDrawing | null {
  return name.trim() === "" || hasDuplicateNumber(tables)
    ? null
    : drawingOf({ name: name.trim(), tables });
}

function drawingOf({ name, tables }: SetupDrawing): SetupDrawing {
  return { name, tables: tables.map(layoutOf) };
}

function draftOf({ name, tables }: SetupDrawing): SetupDraft {
  return { name, tables: tables.map((table) => ({ ...table, key: `held-${table.number}` })) };
}

/** L'ordre des tables ne compte pas : le serveur les rend triées par numéro. */
function sameDrawing(a: SetupDrawing, b: SetupDrawing): boolean {
  return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
}

function sorted({ name, tables }: SetupDrawing): SetupDrawing {
  return { name, tables: [...tables].sort((a, b) => a.number - b.number) };
}
