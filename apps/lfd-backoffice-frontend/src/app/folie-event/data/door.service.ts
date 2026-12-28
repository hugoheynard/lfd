import { inject, Injectable } from '@angular/core';
import type {
  FolieEventDoorAccessIssuedView,
  FolieEventDoorAccessView,
  FolieEventDoorCounterView,
  IssueFolieEventDoorAccessPayload,
} from '@lfd/backoffice-contracts';

import { FolieEventApi } from './folie-event-api';

const SESSIONS = 'sessions';

/** Une page des passages signalés. */
export interface FlaggedPage {
  readonly offset: number;
  readonly limit: number;
}

/**
 * **La porte d'une séance vue par l'équipe** (`plan-e3.md`, § 7.1) : les accès
 * des téléphones, leur ouverture et leur coupure, le compteur.
 */
@Injectable({ providedIn: 'root' })
export class DoorService {
  private readonly api = inject(FolieEventApi);

  accesses(sessionId: string): Promise<readonly FolieEventDoorAccessView[]> {
    return this.api.get([SESSIONS, sessionId, 'door-accesses']);
  }

  /** Le code d'ouverture ne revient qu'ici, une fois : l'API n'en garde que l'empreinte. */
  issue(
    sessionId: string,
    payload: IssueFolieEventDoorAccessPayload,
    intentKey: string,
  ): Promise<FolieEventDoorAccessIssuedView> {
    return this.api.send([SESSIONS, sessionId, 'door-accesses'], payload, intentKey);
  }

  async revoke(accessId: string): Promise<void> {
    await this.api.post(['door-accesses', accessId, 'revoke'], {});
  }

  counter(sessionId: string, { offset, limit }: FlaggedPage): Promise<FolieEventDoorCounterView> {
    return this.api.get([SESSIONS, sessionId, 'door'], {
      offset: String(offset),
      limit: String(limit),
    });
  }
}
