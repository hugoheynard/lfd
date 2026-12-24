import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FolieEventWeekSessionView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldIconComponent,
  FoldMeterComponent,
  FoldSurfaceDirective,
} from 'fold-ng';

import { countdownLabel, whenLabel } from '../data/headliner';
import { fillingRate } from '../data/week';

/**
 * **La soirée phare, en grand** : son affiche entière, et la même, floue, pour teinter le
 * fond de ses couleurs. Toute la surface mène à l'événement.
 */
@Component({
  selector: 'app-fe-week-headliner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldIconComponent,
    FoldMeterComponent,
    FoldSurfaceDirective,
    RouterLink,
  ],
  templateUrl: './week-headliner.html',
  styleUrl: './week-headliner.scss',
})
export class WeekHeadliner {
  readonly session = input.required<FolieEventWeekSessionView>();
  /** Le jour du serveur, `AAAA-MM-JJ`. */
  readonly today = input.required<string>();
  /** En millisecondes. */
  readonly now = input.required<number>();

  protected readonly when = computed(() => whenLabel(this.session(), this.today()));
  protected readonly countdown = computed(() => countdownLabel(this.session(), this.now()));
  protected readonly where = computed(() => {
    const { spaces, venueName } = this.session();
    return spaces.length > 0 ? spaces.join(', ') : venueName;
  });
  protected readonly full = computed(() => this.session().taken >= this.session().capacity);
  protected readonly rate = computed(() => {
    const { taken, capacity } = this.session();
    return fillingRate(taken, capacity);
  });
}
