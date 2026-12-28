import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import type { SeatingPlanSourceView, SeatingSubjectRef } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldListboxComponent,
} from 'fold-ng';

/**
 * **Reprendre le plan d'une autre date**, au lieu d'en ouvrir un neuf. D'un
 * report, tout suit ; d'une autre date du même rendez-vous, la salle seulement.
 */
@Component({
  selector: 'app-fe-seating-plan-sources',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldListboxComponent,
  ],
  templateUrl: './seating-plan-sources.html',
  styleUrl: './seating-plan-sources.scss',
})
export class SeatingPlanSources {
  /** Au moins un plan à reprendre. */
  readonly sources = input.required<readonly SeatingPlanSourceView[]>();
  readonly busy = input(false, { transform: booleanAttribute });

  readonly carried = output<SeatingSubjectRef>();

  /** Le report d'abord : c'est le plan de ces convives-là. */
  private readonly ordered = computed(() => [
    ...this.sources().filter(({ carriesGuests }) => carriesGuests),
    ...this.sources().filter(({ carriesGuests }) => !carriesGuests),
  ]);
  readonly chosenKey = linkedSignal(() => {
    const [first] = this.ordered();
    return first === undefined ? '' : keyOf(first);
  });
  private readonly chosen = computed(
    () => this.ordered().find((source) => keyOf(source) === this.chosenKey()) ?? null,
  );

  protected readonly options = computed(() =>
    this.ordered().map((source) => ({ value: keyOf(source), label: optionLabel(source) })),
  );
  protected readonly carries = computed(() =>
    this.chosen()?.carriesGuests === true
      ? 'Tables, tablées, places, codes, fêtes et allergies sont repris.'
      : 'Seulement les tables et les réglages.',
  );

  carry(): void {
    const chosen = this.chosen();
    if (!this.busy() && chosen !== null) {
      this.carried.emit(chosen.subject);
    }
  }
}

function keyOf({ subject }: SeatingPlanSourceView): string {
  return `${subject.type}/${subject.id}`;
}

function optionLabel({ label, tableCount, carriesGuests }: SeatingPlanSourceView): string {
  const tables = `${tableCount} ${tableCount > 1 ? 'tables' : 'table'}`;
  return carriesGuests ? `${label}, date reportée — ${tables}` : `${label} — ${tables}`;
}
