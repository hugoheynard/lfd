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
import type { FolieEventDashboardView } from '@lfd/backoffice-contracts';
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
import { headlinerOf } from '../data/headliner';
import { MinuteClock } from '../data/minute-clock';
import { daysOf, shiftedWeek, shortWeekLabel, weekLabel } from '../data/week';
import { WeekCalendar } from '../week-calendar/week-calendar';
import { WeekFigures } from '../week-figures/week-figures';
import { WeekHeadliner } from '../week-headliner/week-headliner';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **La première page de Folie Events** (`tableau-de-bord.md`) : la semaine et ses
 * chiffres, sa soirée phare en grand, puis le calendrier. La semaine lue est toujours dans l'adresse, celle d'aujourd'hui comprise :
 * on la partage, on la recharge, et une soirée sait à quelle semaine revenir.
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
    WeekCalendar,
    WeekFigures,
    WeekHeadliner,
  ],
  providers: [MinuteClock],
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.scss',
})
export class DashboardPage {
  private readonly api = inject(DashboardService);
  private readonly router = inject(Router);

  /** `?semaine=AAAA-MM-JJ`, un jour de la semaine montrée ; absent : celle d'aujourd'hui. */
  readonly semaine = input<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly dashboard = signal<FolieEventDashboardView | null>(null);

  protected readonly days = computed(() => {
    const dashboard = this.dashboard();
    return dashboard === null ? [] : daysOf(dashboard);
  });
  protected readonly week = computed(() => {
    const dashboard = this.dashboard();
    return dashboard === null ? '' : weekLabel(dashboard.weekStartsOn);
  });
  protected readonly shortWeek = computed(() => {
    const dashboard = this.dashboard();
    return dashboard === null ? '' : shortWeekLabel(dashboard.weekStartsOn);
  });
  protected readonly now = inject(MinuteClock).now;
  protected readonly headliner = computed(() => {
    const dashboard = this.dashboard();
    return dashboard === null ? null : headlinerOf(dashboard, this.now());
  });
  protected readonly thisWeek = computed(() => this.days().some(({ today }) => today));

  constructor() {
    effect(() => {
      const day = this.semaine();
      untracked(() => {
        // L'adresse vient de nommer la semaine déjà à l'écran : rien à relire.
        if (day === undefined || day !== this.dashboard()?.weekStartsOn) {
          void this.load(day);
        }
      });
    });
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
        if (day === undefined) {
          await this.show(dashboard.weekStartsOn, true);
        }
      }
    } catch {
      if (day === this.semaine()) {
        this.dashboard.set(null);
        this.state.set('error');
      }
    }
  }

  /** @param weeks combien de semaines avancer ; 0 : revenir à celle d'aujourd'hui. */
  async go(weeks: number): Promise<void> {
    const dashboard = this.dashboard();
    if (dashboard !== null) {
      await this.show(weeks === 0 ? null : shiftedWeek(dashboard.weekStartsOn, weeks));
    }
  }

  /** `null` : celle d'aujourd'hui, que le serveur nomme. */
  private async show(semaine: string | null, replaceUrl = false): Promise<void> {
    await this.router.navigate(['/folie-event'], { queryParams: { semaine }, replaceUrl });
  }
}
