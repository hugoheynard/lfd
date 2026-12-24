import { DOCUMENT } from '@angular/common';
import { inject, Injectable, InjectionToken } from '@angular/core';

import { FOLIE_EVENT_DOOR_URL_VALUE } from '../../api/api.env.generated';

/** L'adresse de l'application de scan, posée au build (`FOLIE_EVENT_DOOR_URL`) ; vide : aucune. */
export const FOLIE_EVENT_DOOR_URL = new InjectionToken<string>('FOLIE_EVENT_DOOR_URL', {
  providedIn: 'root',
  factory: () => FOLIE_EVENT_DOOR_URL_VALUE,
});

/** **L'application de scan**, une autre application à une autre adresse. */
@Injectable({ providedIn: 'root' })
export class DoorApp {
  private readonly url = inject(FOLIE_EVENT_DOOR_URL);
  private readonly document = inject(DOCUMENT);

  readonly available = this.url !== '';

  /**
   * Y va, dans le même onglet. Le code voyage après le `#`, qu'aucun serveur ne reçoit ; il
   * ne sert qu'une fois, pendant quinze minutes, et la porte l'efface en arrivant.
   */
  open(code: string, sessionId: string): void {
    const target = new URL(this.url);
    target.hash = new URLSearchParams({ ouvrir: code, seance: sessionId }).toString();
    this.document.defaultView?.location.assign(target.toString());
  }
}
