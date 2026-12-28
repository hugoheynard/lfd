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
  RecordSeatingAllergiesPayload,
  SeatingAllergiesView,
  SeatingAllergyChoiceRef,
  SeatingAllergyOptionsView,
  SeatingAllergyOptionView,
} from "@lfd/backoffice-contracts";
import {
  FoldCheckboxComponent,
  FoldFieldsetComponent,
  FoldListboxComponent,
  FoldTextareaComponent,
} from "fold-ng";

import {
  allergiesPayloadOf,
  type AllergyDraft,
  draftFrom,
  holds,
  retiredChoices,
  toggled,
} from "../model/allergy-draft";

/**
 * **Saisir les allergies d'un convive.** Rien n'est choisi d'avance : ni
 * « aucune », ni l'accord. L'hôte envoie, et garde le bouton.
 */
@Component({
  selector: "lfd-allergies-form",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCheckboxComponent,
    FoldFieldsetComponent,
    FoldListboxComponent,
    FoldTextareaComponent,
  ],
  templateUrl: "./allergies-form.html",
  styleUrl: "./allergies-form.scss",
})
export class AllergiesForm {
  readonly formId = input.required<string>();
  readonly held = input.required<SeatingAllergiesView>();
  readonly options = input.required<SeatingAllergyOptionsView>();
  readonly disabled = input(false, { transform: booleanAttribute });

  readonly submitted = output<RecordSeatingAllergiesPayload>();

  /** La saisie peut-elle partir ? L'hôte tient le bouton. */
  readonly readyChanged = output<boolean>();

  readonly draft = linkedSignal<AllergyDraft>(() => draftFrom(this.held()));
  /** `null` : il manque une réponse, un choix ou l'accord. */
  readonly payload = computed(() =>
    allergiesPayloadOf(this.draft(), this.options().consentVersion),
  );
  protected readonly retired = computed(() => retiredChoices(this.held(), this.options()));
  protected readonly answers = [
    { value: "none", label: "Aucune allergie" },
    { value: "declared", label: "Une ou plusieurs allergies" },
  ] as const;

  constructor() {
    effect(() => this.readyChanged.emit(this.payload() !== null));
  }

  set(change: Partial<AllergyDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  protected isHeld(kind: SeatingAllergyChoiceRef["kind"], key: string): boolean {
    return holds(this.draft().choices, { kind, key });
  }

  toggle(
    choice: SeatingAllergyChoiceRef,
    checked: boolean,
    family?: SeatingAllergyOptionView,
  ): void {
    this.set({ choices: toggled(this.draft().choices, choice, checked, family) });
  }

  submit(): void {
    const payload = this.payload();
    if (payload !== null && !this.disabled()) {
      this.submitted.emit(payload);
    }
  }

  /** Une famille d'un seul élément du même nom (« Lait ») n'a rien à préciser. */
  protected detailed({ label, entries }: SeatingAllergyOptionView): boolean {
    return entries.length > 1 || (entries.length === 1 && entries[0]?.label !== label);
  }
}
