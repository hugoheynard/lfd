import { inject, Injectable } from '@angular/core';
import type {
  FolieEventTicketingKeyPurpose,
  FolieEventTicketingKeysView,
} from '@lfd/backoffice-contracts';

import { GestureIntents, sentOnce } from '../../shared/gesture-intents';
import { FolieEventApi } from './folie-event-api';

const KEYS = 'ticketing-keys';

/**
 * **Les clés des billets** (`plan-cles-des-billets.md`, § 5). Le service tient la
 * clé d'intention de chaque geste tant qu'il n'a pas abouti : recommencer, même
 * après avoir quitté la page, ne crée pas une seconde clé.
 */
@Injectable({ providedIn: 'root' })
export class TicketingKeysService {
  private readonly api = inject(FolieEventApi);
  private readonly intents = new GestureIntents();

  read(): Promise<FolieEventTicketingKeysView> {
    return this.api.get([KEYS]);
  }

  /** Une clé neuve ; l'ancienne reconnaît toujours ce qu'elle a signé. */
  rotate(purpose: FolieEventTicketingKeyPurpose): Promise<void> {
    return sentOnce(this.intents, `rotate:${purpose}`, (intentKey) =>
      this.api.send<void>([KEYS, purpose, 'rotate'], {}, intentKey),
    );
  }

  /** Ce que cette clé a signé ne marche plus. */
  withdraw(keyId: string): Promise<void> {
    return sentOnce(this.intents, `withdraw:${keyId}`, (intentKey) =>
      this.api.send<void>([KEYS, keyId, 'withdraw'], {}, intentKey),
    );
  }
}
