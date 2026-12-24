import { HttpErrorResponse } from '@angular/common/http';

const TOO_MANY = 429;
const FIRST_SERVER_ERROR = 500;

const RETRY = 'Le service ne répond pas pour l’instant. Réessayez dans une minute.';

/**
 * Ce qu'on dit d'un refus : la phrase de l'API, écrite pour la personne, sinon
 * une des nôtres. Une panne ne montre jamais son détail.
 */
export function refusalOf(error: unknown): string {
  if (!(error instanceof HttpErrorResponse) || error.status >= FIRST_SERVER_ERROR) {
    return RETRY;
  }
  if (error.status === 0) {
    return 'Pas de connexion. Vérifiez votre réseau, puis réessayez.';
  }
  if (error.status === TOO_MANY) {
    return 'Trop de demandes à la suite. Patientez une minute, puis réessayez.';
  }
  const body: unknown = error.error;
  return typeof body === 'object' &&
    body !== null &&
    'message' in body &&
    typeof body.message === 'string'
    ? body.message
    : RETRY;
}
