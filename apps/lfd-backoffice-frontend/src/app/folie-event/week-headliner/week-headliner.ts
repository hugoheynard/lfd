import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FolieEventWeekSessionView } from '@lfd/backoffice-contracts';
import { MediaWidthPipe } from '@lfd/front-ops/media-width';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldIconComponent,
  FoldMeterComponent,
  FoldSurfaceDirective,
} from 'fold-ng';

import { DoorScan } from '../data/door-scan';
import { countdownLabel, whenLabel } from '../data/headliner';
import { isFull } from '../data/session-sale';
import { fillingRate } from '../data/week';

/**
 * **La soirée phare, en grand** : son affiche entière, et la même, floue, pour teinter le
 * fond de ses couleurs. Toute la surface mène à l'événement, sauf « Scanner » : il ouvre la
 * porte de la soirée sur l'appareil qu'on tient.
 */
@Component({
  selector: 'app-fe-week-headliner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldIconComponent,
    FoldMeterComponent,
    FoldSurfaceDirective,
    RouterLink,
    MediaWidthPipe,
  ],
  providers: [DoorScan],
  templateUrl: './week-headliner.html',
  styleUrl: './week-headliner.scss',
})
export class WeekHeadliner {
  protected readonly scan = inject(DoorScan);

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
  protected readonly full = computed(() => isFull(this.session()));
  protected readonly rate = computed(() => {
    const { taken, capacity } = this.session();
    return fillingRate(taken, capacity);
  });

  protected readonly scannable = computed(() =>
    this.scan.possible(this.session(), this.today(), this.now()),
  );
}
