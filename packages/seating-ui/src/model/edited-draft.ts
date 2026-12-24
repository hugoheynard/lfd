import { computed, linkedSignal, type Signal } from "@angular/core";

import { isTyping } from "../focus/is-typing";
import { type DraftHistory, redone, startedAt, stepped, undone } from "./draft-history";

/** Ce qui change d'un dessin à l'autre : sa lecture, sa saisie, et ce qui les compare. */
export interface DraftRules<Drawing, Draft extends object> {
  /** Ce que tient le serveur ; il ne change d'identité que si le dessin a changé. */
  readonly held: Signal<Drawing>;
  /** Par quoi commence la saisie ; absent : par ce que tient le serveur. */
  readonly start?: Signal<Drawing>;
  readonly editable: Signal<boolean>;
  readonly busy: Signal<boolean>;
  readonly draftOf: (drawing: Drawing) => Draft;
  /** `null` : il manque quelque chose, on ne peut pas l'enregistrer. */
  readonly drawingOf: (draft: Draft) => Drawing | null;
  readonly sameDrawing: (a: Drawing, b: Drawing) => boolean;
  readonly sameDraft: (a: Draft, b: Draft) => boolean;
  /** Les champs qu'on tape lettre après lettre ; tout autre changement est un geste. */
  readonly typed: readonly (keyof Draft)[];
}

/**
 * **Un dessin en cours de saisie**, qui s'annule et se rétablit. Il repart de zéro quand le
 * dessin change au serveur : on n'annule pas un enregistrement.
 */
export class EditedDraft<Drawing, Draft extends object> {
  private readonly history = linkedSignal<Drawing, DraftHistory<Draft>>({
    source: () => (this.rules.start ?? this.rules.held)(),
    computation: (drawing) => startedAt(this.rules.draftOf(drawing)),
  });
  private readonly canAct = computed(() => this.rules.editable() && !this.rules.busy());

  readonly present = computed(() => this.history().present);
  readonly canUndo = computed(() => this.canAct() && this.history().past.length > 0);
  readonly canRedo = computed(() => this.canAct() && this.history().future.length > 0);
  readonly drawing = computed(() => this.rules.drawingOf(this.present()));
  /** Quitter perdrait quelque chose, même un dessin encore impossible à enregistrer. */
  readonly dirty = computed(() => {
    const { held, draftOf, sameDraft, sameDrawing } = this.rules;
    const drawing = this.drawing();
    return drawing === null
      ? !sameDraft(this.present(), draftOf(held()))
      : !sameDrawing(drawing, held());
  });
  readonly canSave = computed(() => this.canAct() && this.dirty() && this.drawing() !== null);

  constructor(private readonly rules: DraftRules<Drawing, Draft>) {}

  set(change: Partial<Draft>): void {
    this.history.update((history) =>
      stepped(history, { ...history.present, ...change }, this.typedField(change)),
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
  pressShortcut(event: KeyboardEvent): void {
    const key = event.key.toLowerCase();
    const asked = (event.metaKey || event.ctrlKey) && (key === "z" || key === "y");
    if (!asked || isTyping(event)) {
      return;
    }
    event.preventDefault();
    if (key === "y" || event.shiftKey) {
      this.redo();
    } else {
      this.undo();
    }
  }

  private typedField(change: Partial<Draft>): string | null {
    const [field, ...others] = Object.keys(change);
    return field === undefined ||
      others.length > 0 ||
      !this.rules.typed.some((typed) => typed === field)
      ? null
      : field;
  }
}
