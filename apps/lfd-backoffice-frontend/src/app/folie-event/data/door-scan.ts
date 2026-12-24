import { inject, Injectable } from '@angular/core';
import type { FolieEventWeekSessionView } from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../auth/permissions.store';
import { GestureIntents, shownOnce } from '../../shared/gesture-intents';
import { DoorApp } from './door-app';
import { DoorService } from './door.service';
import { Gesture } from './gesture';
import { isOver } from './session-sale';

/** La limite du serveur. */
const MAX_LABEL = 60;

/**
 * **« Scanner »** : ouvre la porte d'une soirée sur l'appareil qu'on tient. Fourni par chaque
 * composant qui montre le bouton : son attente et son refus sont les siens.
 */
@Injectable()
export class DoorScan {
  private readonly doors = inject(DoorService);
  private readonly doorApp = inject(DoorApp);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();
  readonly gesture = new Gesture();

  /** Le jour même, tant qu'elle n'est pas finie : plus tôt, on ouvrirait une porte pour rien. */
  possible(session: FolieEventWeekSessionView, today: string, now: number): boolean {
    const { status, day, startsAt } = session;
    return (
      this.doorApp.available &&
      this.permissions.can('folie_event_door:write') &&
      (status === 'published' || status === 'paused') &&
      (day === today || now >= Date.parse(startsAt)) &&
      !isOver(session, now)
    );
  }

  /** Chaque départ prend un accès neuf : le code ne se remontre pas, et n'a servi à personne d'autre. */
  async start({ sessionId }: FolieEventWeekSessionView): Promise<void> {
    const label = this.phoneLabel();
    await this.gesture.run('La porte n’a pas pu être ouverte.', async () => {
      const { openingCode } = await shownOnce(this.intents, `${sessionId} ${label}`, (key) =>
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
