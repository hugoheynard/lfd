import { inject, Injectable } from '@angular/core';
import type {
  ChooseFolieEventSpacesPayload,
  FolieEventSpaceChoiceView,
} from '@lfd/backoffice-contracts';

import { FolieEventApi } from './folie-event-api';

/** Qui choisit : un événement, ou un récurrent pour toutes ses dates. */
export interface SpaceHolder {
  readonly type: 'events' | 'recurring-events';
  readonly id: string;
}

/** **Où se tient un événement** : les espaces de son lieu. */
@Injectable({ providedIn: 'root' })
export class SpacesService {
  private readonly api = inject(FolieEventApi);

  of({ type, id }: SpaceHolder): Promise<FolieEventSpaceChoiceView> {
    return this.api.get([type, id, 'spaces']);
  }

  choose({ type, id }: SpaceHolder, payload: ChooseFolieEventSpacesPayload): Promise<void> {
    return this.api.put([type, id, 'spaces'], payload);
  }
}
