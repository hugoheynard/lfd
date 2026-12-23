import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import type { WeekDay } from '../data/week';
import { WeekSessionCard } from '../week-session-card/week-session-card';

/** **La semaine, jour par jour** : sept colonnes, ou une liste de jours quand la place manque. */
@Component({
  selector: 'app-fe-week-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [WeekSessionCard],
  templateUrl: './week-calendar.html',
  styleUrl: './week-calendar.scss',
})
export class WeekCalendar {
  readonly days = input.required<readonly WeekDay[]>();
}
