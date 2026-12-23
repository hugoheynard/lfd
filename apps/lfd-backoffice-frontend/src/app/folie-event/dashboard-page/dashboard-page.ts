import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import type {
  FolieEventCompanyTotalView,
  FolieEventCompanyView,
  FolieEventDashboardView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPageSectionComponent,
  FoldSurfaceDirective,
} from 'fold-ng';

import { DashboardService } from '../data/dashboard.service';
import { ProgrammeService } from '../data/programme.service';
import { daysOf, shiftedWeek, weekLabel } from '../data/week';
import { TicketingTotalCard } from '../ticketing-total-card/ticketing-total-card';
import { WeekCalendar } from '../week-calendar/week-calendar';
import { WeekFigures } from '../week-figures/week-figures';

type LoadState = 'loading' | 'error' | 'ready';

interface Totals {
  readonly totals: readonly FolieEventCompanyTotalView[];
  readonly companies: readonly FolieEventCompanyView[];
}

/**
 * **La première page de Folie Event** (`tableau-de-bord.md`) : la semaine et ses
 * chiffres, puis le total de la billetterie. La semaine est dans l'adresse ; en changer
 * ne relit pas le total, qui parcourt tout l'historique.
 */
@Component({
  selector: 'app-fe-dashboard-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldButtonIconComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldPageSectionComponent,
    FoldSurfaceDirective,
    TicketingTotalCard,
    WeekCalendar,
    WeekFigures,
  ],
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.scss',
})
export class DashboardPage {
  private readonly api = inject(DashboardService);
  private readonly programme = inject(ProgrammeService);
  private readonly router = inject(Router);

  /** `?semaine=AAAA-MM-JJ`, un jour de la semaine montrée ; absent : celle d'aujourd'hui. */
  readonly semaine = input<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly dashboard = signal<FolieEventDashboardView | null>(null);
  protected readonly totalsState = signal<LoadState>('loading');
  protected readonly totals = signal<Totals | null>(null);

  protected readonly days = computed(() => {
    const dashboard = this.dashboard();
    return dashboard === null ? [] : daysOf(dashboard);
  });
  protected readonly week = computed(() => {
    const dashboard = this.dashboard();
    return dashboard === null ? '' : weekLabel(dashboard.weekStartsOn);
  });
  protected readonly thisWeek = computed(() => this.days().some(({ today }) => today));

  constructor() {
    effect(() => {
      const day = this.semaine();
      untracked(() => void this.load(day));
    });
    void this.loadTotals();
  }

  /** La semaine affichée reste à l'écran pendant qu'on lit la suivante. */
  async load(day = this.semaine()): Promise<void> {
    if (this.dashboard() === null) {
      this.state.set('loading');
    }
    try {
      const dashboard = await this.api.week(day);
      if (day === this.semaine()) {
        this.dashboard.set(dashboard);
        this.state.set('ready');
      }
    } catch {
      if (day === this.semaine()) {
        this.dashboard.set(null);
        this.state.set('error');
      }
    }
  }

  async loadTotals(): Promise<void> {
    this.totalsState.set('loading');
    try {
      const [totals, companies] = await Promise.all([
        this.api.totals(),
        this.programme.companies(),
      ]);
      this.totals.set({ totals, companies });
      this.totalsState.set('ready');
    } catch {
      this.totalsState.set('error');
    }
  }

  /** @param weeks combien de semaines avancer ; 0 : revenir à celle d'aujourd'hui. */
  async go(weeks: number): Promise<void> {
    const dashboard = this.dashboard();
    if (dashboard !== null) {
      const semaine = weeks === 0 ? null : shiftedWeek(dashboard.weekStartsOn, weeks);
      await this.router.navigate(['/folie-event'], { queryParams: { semaine } });
    }
  }
}
