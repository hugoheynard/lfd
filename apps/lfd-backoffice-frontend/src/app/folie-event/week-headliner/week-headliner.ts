import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FolieEventWeekSessionView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldIconComponent,
  FoldMeterComponent,
  FoldSurfaceDirective,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { GestureIntents, shownOnce } from '../../shared/gesture-intents';
import { DoorApp } from '../data/door-app';
import { DoorService } from '../data/door.service';
import { Gesture } from '../data/gesture';
import { countdownLabel, whenLabel } from '../data/headliner';
import { fillingRate } from '../data/week';

/** La limite du serveur. */
const MAX_LABEL = 60;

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
  ],
  templateUrl: './week-headliner.html',
  styleUrl: './week-headliner.scss',
})
export class WeekHeadliner {
  private readonly doors = inject(DoorService);
  private readonly doorApp = inject(DoorApp);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new Gesture();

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

  /** Le jour même, tant qu'elle n'est pas finie : plus tôt, on ouvrirait une porte pour rien. */
  protected readonly scannable = computed(() => {
    const { day, startsAt, endsAt } = this.session();
    const now = this.now();
    const tonight = day === this.today() || now >= Date.parse(startsAt);
    return (
      this.doorApp.available &&
      this.permissions.can('folie_event_door:write') &&
      tonight &&
      now < Date.parse(endsAt)
    );
  });

  /** Chaque départ prend un accès neuf : le code ne se remontre pas, et n'a servi à personne d'autre. */
  protected async scan(): Promise<void> {
    const { sessionId } = this.session();
    const label = this.phoneLabel();
    await this.gesture.run('La porte n’a pas pu être ouverte.', async () => {
      const { openingCode } = await shownOnce(this.intents, label, (key) =>
        this.doors.issue(sessionId, { label }, key),
      );
      this.doorApp.open(openingCode, sessionId);
    });
  }

  /** Qui scanne, dans la liste des accès de la soirée. */
  private phoneLabel(): string {
    const name = this.permissions.identity()?.firstName?.trim() ?? '';
    return (name === '' ? 'Un téléphone de l’équipe' : `Téléphone de ${name}`).slice(0, MAX_LABEL);
  }
}
