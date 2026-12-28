import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  linkedSignal,
  output,
} from "@angular/core";
import type {
  RecordSeatingCelebrationPayload,
  SeatingCelebrationKind,
} from "@lfd/backoffice-contracts";
import {
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldListboxComponent,
  FoldTextareaComponent,
} from "fold-ng";

import { CELEBRATION_LABELS, type CelebratingBooking } from "../model/service-sheet";

export interface CelebrationDraft extends Omit<RecordSeatingCelebrationPayload, "kind"> {
  readonly kind: SeatingCelebrationKind | null;
}

const NOTHING: CelebrationDraft = { kind: null, note: "", guestRef: null, surprise: false };

/** **Dire ce qu'une réservation fête.** L'hôte envoie, et garde le bouton. */
@Component({
  selector: "lfd-celebration-form",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldListboxComponent,
    FoldTextareaComponent,
  ],
  templateUrl: "./celebration-form.html",
  styleUrl: "./celebration-form.scss",
})
export class CelebrationForm {
  readonly formId = input.required<string>();
  readonly booking = input.required<CelebratingBooking>();
  readonly disabled = input(false, { transform: booleanAttribute });

  readonly submitted = output<RecordSeatingCelebrationPayload>();

  /** La saisie peut-elle partir ? L'hôte tient le bouton. */
  readonly readyChanged = output<boolean>();

  readonly draft = linkedSignal<CelebrationDraft>(() => {
    const held = this.booking().celebration;
    if (held === null) {
      return NOTHING;
    }
    const { kind, note, guestRef, surprise } = held;
    return { kind, note, guestRef, surprise };
  });
  /** `null` : il manque l'occasion, ou la note d'une autre occasion. */
  readonly payload = computed<RecordSeatingCelebrationPayload | null>(() => {
    const { kind, note, ...rest } = this.draft();
    const text = note.trim();
    return kind === null || (kind === "other" && text === "")
      ? null
      : { ...rest, kind, note: text };
  });

  protected readonly kinds = (["birthday", "wedding", "other"] as const).map((value) => ({
    value,
    label: CELEBRATION_LABELS[value],
  }));
  protected readonly guests = computed(() =>
    this.booking().guests.map(({ ref, label }) => ({ value: ref, label })),
  );
  protected readonly needsNote = computed(() => this.draft().kind === "other");

  constructor() {
    effect(() => this.readyChanged.emit(this.payload() !== null));
  }

  set(change: Partial<CelebrationDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  submit(): void {
    const payload = this.payload();
    if (payload !== null && !this.disabled()) {
      this.submitted.emit(payload);
    }
  }
}
