import { httpErrorMessage } from '@lfd/endpoints';

/**
 * Ce qu'un envoi raté demande.
 *
 * - `retry` : le réseau ou le serveur n'a pas répondu ; on réessaie tout seul.
 * - `signed_out` : la session est expirée, ou c'est celle d'une autre
 *   personne ; celle qui a lu se reconnecte.
 * - `refused` : le serveur a compris et dit non ; insister n'y changerait rien.
 */
export type SendFailureKind = 'retry' | 'signed_out' | 'refused';

/** Une autre personne s'est connectée sur ce poste, dans un autre onglet. */
export class AnotherPersonError extends Error {}

export interface SendFailure {
  readonly kind: SendFailureKind;
  readonly message: string;
}

const UNAUTHORIZED = 401;
/** Les 4xx qui passent avec le temps : délai dépassé, trop tôt, trop de requêtes. */
const TRANSIENT_STATUSES: readonly number[] = [408, 425, 429];

export function sendFailureOf(error: unknown): SendFailure {
  if (error instanceof AnotherPersonError) {
    return {
      kind: 'signed_out',
      message:
        'Une autre personne s’est connectée sur ce poste. Rechargez la page ; vos lectures restent gardées, elles partiront à votre reconnexion.',
    };
  }
  const status = statusOf(error);
  if (status === UNAUTHORIZED) {
    return {
      kind: 'signed_out',
      message: 'Votre session a expiré. Reconnectez-vous : les lectures partiront ensuite.',
    };
  }
  if (status !== null && status >= 400 && status < 500 && !TRANSIENT_STATUSES.includes(status)) {
    return {
      kind: 'refused',
      message: httpErrorMessage(error, 'Le serveur a refusé ces lectures, sans dire pourquoi.'),
    };
  }
  return { kind: 'retry', message: 'Le serveur ne répond pas. Un nouvel essai part tout seul.' };
}

function statusOf(error: unknown): number | null {
  if (typeof error !== 'object' || error === null || !('status' in error)) {
    return null;
  }
  return typeof error.status === 'number' ? error.status : null;
}
