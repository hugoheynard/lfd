import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { RegularAbsenteesView, RegularAbsenteeView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldNumberInputComponent,
  type FoldTableColumn,
  type FoldTableEmpty,
} from 'fold-ng';

import { dayLabel } from '../../cockpit/cockpit-bar/tomorrow-orders';
import { DailySummaryService } from '../daily-summary.service';

const DEFAULT_MIN_DAYS_PER_WEEK = 3;
const DEFAULT_WEEKS = 4;

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Les réguliers absents** d'un jour de service : les comptes qui commandent
 * au moins N jours par semaine en moyenne sur W semaines, et n'ont rien pour
 * ce jour-là. Le seuil se règle ici ; le mail du soir prendra le sien.
 */
@Component({
  selector: 'app-regular-absentees',
  imports: [
    FoldButtonComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldNumberInputComponent,
    RouterLink,
  ],
  templateUrl: './regular-absentees.html',
  styleUrl: './regular-absentees.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegularAbsentees implements OnInit {
  private readonly api = inject(DailySummaryService);

  /** Le jour de service visé, `AAAA-MM-JJ`. */
  readonly day = input.required<string>();

  protected readonly minDaysPerWeek = signal<number>(DEFAULT_MIN_DAYS_PER_WEEK);
  protected readonly weeks = signal<number>(DEFAULT_WEEKS);
  protected readonly state = signal<LoadState>('loading');
  protected readonly view = signal<RegularAbsenteesView | null>(null);

  protected readonly columns: readonly FoldTableColumn<RegularAbsenteeView>[] = [
    { key: 'name', label: 'Compte' },
    { key: 'daysPerWeek', label: 'Jours / sem.', numeric: true, width: '7rem' },
    { key: 'lastServiceDay', label: 'Dernière commande', width: '12rem' },
  ];
  protected readonly rowKey = (row: RegularAbsenteeView): string => row.companyId;
  protected readonly dayLabel = dayLabel;

  protected readonly nobodyMissing: FoldTableEmpty = {
    title: 'Tous les comptes réguliers ont commandé',
  };

  ngOnInit(): void {
    void this.load();
  }

  protected setMinDaysPerWeek(value: number | null): void {
    if (value === null || value <= 0) return;
    this.minDaysPerWeek.set(value);
    void this.load();
  }

  protected setWeeks(value: number | null): void {
    if (value === null || value < 1) return;
    this.weeks.set(value);
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.view.set(
        await this.api.regularAbsentees(this.day(), this.minDaysPerWeek(), this.weeks()),
      );
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
