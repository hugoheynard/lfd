import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { smallSessions } from '../data/headliner';
import type { WeekDay } from '../data/week';
import { WeekSessionCard } from '../week-session-card/week-session-card';

/** Un jour vide garde de quoi se lire, et laisse sa place aux autres. */
const EMPTY_COLUMN = 'minmax(5.5rem, 0.3fr)';
const BUSY_COLUMN = 'minmax(0, 1fr)';

/**
 * **La semaine, jour par jour** : sept colonnes, étroites les jours vides, ou une liste de
 * jours quand la place manque. Une petite séance tient sur une ligne, les soirées gardent
 * leur affiche.
 */
@Component({
  selector: 'app-fe-week-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [WeekSessionCard],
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
  protected readonly small = computed(() =>
    smallSessions(this.days().flatMap(({ sessions }) => sessions)),
  );
}
