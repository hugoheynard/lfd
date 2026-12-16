import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { FoldButtonComponent, FoldDateComponent } from 'fold-ng';

import { type DayRange, lastMonth, monthToDate } from '../data/days';

/**
 * **Choisir une période** : deux jours, compris tous les deux, ou un des deux
 * mois qu'on demande le plus. Aucun appel : la page la met dans son adresse.
 */
@Component({
  selector: 'app-period-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldDateComponent],
  templateUrl: './period-form.html',
  styleUrl: './period-form.scss',
})
export class PeriodForm {
  readonly days = input.required<DayRange>();
  /** Le jour de Paris : rien ne se lit au-delà. */
  readonly today = input.required<string>();
  readonly chosen = output<DayRange>();

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly from = linkedSignal(() => this.days().from);
  readonly to = linkedSignal(() => this.days().to);
  protected readonly reversed = computed(
    () => this.from() !== '' && this.to() !== '' && this.from() > this.to(),
  );
  protected readonly errors = computed(() =>
    this.reversed() ? [{ kind: 'order', message: 'Le dernier jour vient avant le premier.' }] : [],
  );
  readonly canShow = computed(
    () =>
      this.from() !== '' &&
      this.to() !== '' &&
      !this.reversed() &&
      (this.from() !== this.days().from || this.to() !== this.days().to),
  );

  show(): void {
    if (this.canShow()) {
      this.chosen.emit({ from: this.from(), to: this.to() });
    }
  }

  thisMonth(): void {
    this.chosen.emit(monthToDate(this.today()));
  }

  previousMonth(): void {
    this.chosen.emit(lastMonth(this.today()));
  }
}
