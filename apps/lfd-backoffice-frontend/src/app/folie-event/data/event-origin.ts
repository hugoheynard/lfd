import type { FolieEventEventView } from '@lfd/backoffice-contracts';

import { dayOf } from './event-list';

/** Une date suit-elle encore l'événement récurrent qui l'a créée, et sinon pourquoi ? */
export interface OriginLink {
  readonly recurringEventId: string;
  readonly follows: boolean;
  readonly why: string;
}

/**
 * La règle du serveur (`effectsOnDates`) : seule une date à venir, en brouillon et jamais
 * modifiée à la main se réécrit. `null` : un événement isolé.
 */
export function originLinkOf(
  { origin, status }: Pick<FolieEventEventView, 'origin' | 'status'>,
  now: number,
): OriginLink | null {
  if (origin === null) {
    return null;
  }
  const { recurringEventId, day, handEdited } = origin;
  const why = detached(status, handEdited, day <= dayOf(new Date(now).toISOString()));
  return {
    recurringEventId,
    follows: why === null,
    why: why ?? 'ses changements s’appliquent ici',
  };
}

function detached(
  status: FolieEventEventView['status'],
  handEdited: boolean,
  past: boolean,
): string | null {
  switch (status) {
    case 'published':
      return 'elle est publiée';
    case 'paused':
      return 'elle est suspendue';
    case 'cancelled':
      return 'elle est annulée';
    case 'archived':
      return 'elle est archivée';
    case 'draft':
      if (handEdited) {
        return 'elle a été modifiée à la main';
      }
      return past ? 'son jour est arrivé' : null;
  }
}
