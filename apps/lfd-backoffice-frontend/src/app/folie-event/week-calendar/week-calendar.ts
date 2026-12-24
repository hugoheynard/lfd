import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  untracked,
  viewChild,
} from '@angular/core';
import { FoldBadgeComponent } from 'fold-ng';

import { smallSessions } from '../data/headliner';
import type { WeekDay } from '../data/week';
import { WeekSessionCard } from '../week-session-card/week-session-card';

/** Un jour vide garde de quoi se lire, et laisse sa place aux autres. */
const EMPTY_COLUMN = 'minmax(5.5rem, 0.3fr)';
const BUSY_COLUMN = 'minmax(0, 1fr)';

/**
 * **La semaine, jour par jour** : sept colonnes, étroites les jours vides, ou une liste de
 * jours quand la place manque. Une petite séance tient sur une ligne, les soirées gardent
 * leur affiche. Au téléphone, les jours défilent de côté, et la page s'ouvre sur aujourd'hui.
 */
@Component({
  selector: 'app-fe-week-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldBadgeComponent, WeekSessionCard],
  templateUrl: './week-calendar.html',
  styleUrl: './week-calendar.scss',
})
export class WeekCalendar {
  readonly days = input.required<readonly WeekDay[]>();

  protected readonly columns = computed(() => {
    const busy = this.days().map(({ sessions }) => sessions.length > 0);
    // Une semaine entièrement vide n'a personne à qui laisser la place.
    return busy
      .map((held) => (held || !busy.includes(true) ? BUSY_COLUMN : EMPTY_COLUMN))
      .join(' ');
  });
  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');
  private readonly week = computed(() => this.days()[0]?.day);

  constructor() {
    // Une fois par semaine lue : relire la même ne déplace pas ce qu'on regarde.
    afterRenderEffect(() => {
      this.week();
      untracked(() => this.showToday());
    });
  }

  private showToday(): void {
    const list = this.list().nativeElement;
    const today = list.querySelector<HTMLElement>('.today');
    list.scrollLeft = today === null ? 0 : today.offsetLeft - list.offsetLeft;
  }

  protected countLabel({ sessions }: WeekDay): string {
    return `${sessions.length} ${sessions.length > 1 ? 'événements' : 'événement'}`;
  }

  protected readonly small = computed(() =>
    smallSessions(this.days().flatMap(({ sessions }) => sessions)),
  );
}
