import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { FolieEventDashboardView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPageSectionComponent,
  FoldSurfaceDirective,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { DashboardService } from '../data/dashboard.service';
import { headlinerOf } from '../data/headliner';
import { MinuteClock } from '../data/minute-clock';
import { isToPublish } from '../data/session-sale';
import { daysOf, shiftedWeek, shortWeekLabel, weekLabel } from '../data/week';
import { WeekCalendar } from '../week-calendar/week-calendar';
import { WeekFigures } from '../week-figures/week-figures';
import { WeekHeadliner } from '../week-headliner/week-headliner';

type LoadState = 'loading' | 'error' | 'ready';

const WEEK_VIEW = 'semaine';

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
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldPageSectionComponent,
    FoldSurfaceDirective,
    RouterLink,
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
  private readonly permissions = inject(PermissionsStore);

  private readonly masthead = viewChild.required('masthead', { read: ElementRef<HTMLElement> });
  /**
   * Ce qu'il y a au-dessus de « Focus » : l'en-tête de l'app et la bande, dont la hauteur
   * change avec ses lignes. `null` : pas encore mesuré.
   */
  protected readonly focusAbove = signal<string | null>(null);

  /** `?semaine=AAAA-MM-JJ`, un jour de la semaine montrée ; absent : celle d'aujourd'hui. */
  readonly semaine = input<string>();
  /** `?vue=semaine` : au téléphone, le calendrier au lieu de la grande affiche. */
  readonly vue = input<string>();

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
  /** Sans soirée phare, il n'y a que la semaine à montrer. */
  protected readonly focused = computed(
    () => this.vue() !== WEEK_VIEW && this.headliner() !== null,
  );
  /** Les événements de la semaine à publier, pour qui peut le faire. */
  protected readonly drafts = computed(() => {
    const sessions = this.dashboard()?.sessions ?? [];
    return this.permissions.can('folie_event_programme:write')
      ? new Set(
          sessions
            .filter((session) => isToPublish(session, this.now()))
            .map(({ eventId }) => eventId),
        ).size
      : 0;
  });
  protected readonly thisWeek = computed(() => this.days().some(({ today }) => today));

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const band = this.masthead().nativeElement;
      const observer = new ResizeObserver(() => this.measure(band));
      observer.observe(band);
      destroyRef.onDestroy(() => observer.disconnect());
    });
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

  /** La bande touche le haut de la zone qui défile, donc le bas de l'en-tête. */
  private measure(band: HTMLElement): void {
    const scroller = scrollerOf(band);
    const above = band.offsetHeight + (scroller?.getBoundingClientRect().top ?? 0);
    this.focusAbove.set(`${Math.ceil(above)}px`);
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
    await this.router.navigate(['/folie-event'], {
      queryParams: { semaine },
      queryParamsHandling: 'merge',
      replaceUrl,
    });
  }

  /** Dans l'adresse : revenir d'une soirée retrouve la vue qu'on lisait. */
  protected async look(focus: boolean): Promise<void> {
    await this.router.navigate(['/folie-event'], {
      queryParams: { vue: focus ? null : WEEK_VIEW },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}

function scrollerOf(element: HTMLElement): HTMLElement | null {
  let parent = element.parentElement;
  while (parent !== null && getComputedStyle(parent).overflowY !== 'auto') {
    parent = parent.parentElement;
  }
  return parent;
}
