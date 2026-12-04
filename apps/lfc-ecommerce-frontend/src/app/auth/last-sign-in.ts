import { HttpResponse, type HttpInterceptorFn } from '@angular/common/http';
import { tap } from 'rxjs';

import {
  CUSTOMER_CONNECTION,
  EMAIL_CODE_CONNECTION,
  FACEBOOK_CONNECTION,
  GOOGLE_CONNECTION,
} from './auth.config';
import { readLastConnection } from './auth-redirect';

/**
 * **« Dernière connexion sur cet appareil : Google »** — le moyen qui a
 * réellement ouvert le compte la dernière fois, rappelé au-dessus des choix.
 *
 * Un compte n'ouvre que par le moyen qui lui est rattaché ; un autre moyen
 * sous la même adresse est refusé (`account.identity.link_required`). Le
 * rappel évite ce refus plutôt que de l'expliquer après coup.
 *
 * 🔴 **Distinct de la dernière connexion DEMANDÉE** (`readLastConnection`),
 * écrite au départ chez Auth0 : celle-là dit ce qu'on a essayé, y compris un
 * moyen refusé. Celle-ci n'est écrite que quand l'API a ACCEPTÉ la session
 * (`GET /me` en succès) — un essai refusé ne la remplace donc pas.
 *
 * Elle vit dans le stockage local du navigateur et ne porte qu'un nom de
 * connexion, aucune donnée personnelle. Elle survit à la déconnexion : c'est
 * précisément là qu'elle sert.
 */
const LAST_SIGN_IN_KEY = 'lfc-last-sign-in';

/** Les moyens qu'on sait rappeler. */
export type SignInMethod = 'google' | 'facebook' | 'emailCode' | 'password';

const METHOD_OF_CONNECTION: Readonly<Record<string, SignInMethod>> = {
  [GOOGLE_CONNECTION]: 'google',
  [FACEBOOK_CONNECTION]: 'facebook',
  [EMAIL_CODE_CONNECTION]: 'emailCode',
  [CUSTOMER_CONNECTION]: 'password',
};

/** Le moyen de la dernière session acceptée sur ce navigateur, ou `null`. */
export function readLastSignIn(): SignInMethod | null {
  try {
    return METHOD_OF_CONNECTION[localStorage.getItem(LAST_SIGN_IN_KEY) ?? ''] ?? null;
  } catch {
    return null;
  }
}

function writeLastSignIn(connection: string): void {
  try {
    localStorage.setItem(LAST_SIGN_IN_KEY, connection);
  } catch {
    // Stockage refusé : le rappel ne s'affichera pas, rien d'autre ne change.
  }
}

/**
 * Oublie le rappel s'il nomme le moyen qu'on vient de détacher du compte :
 * rappeler « Google » à qui vient de retirer Google l'enverrait droit sur le
 * refus que le rappel doit éviter.
 */
export function forgetLastSignInIf(connection: string): void {
  try {
    if (localStorage.getItem(LAST_SIGN_IN_KEY) === connection) {
      localStorage.removeItem(LAST_SIGN_IN_KEY);
    }
  } catch {
    // Stockage refusé : il n'y avait rien à oublier.
  }
}

/** `GET /me` : la lecture que l'API ne rend qu'à une session acceptée. */
function isMeRead(method: string, url: string): boolean {
  return method === 'GET' && new URL(url, 'http://local').pathname.endsWith('/me');
}

/**
 * Retient le moyen de connexion quand l'API accepte la session : un
 * `GET /me` en succès suit forcément un retour d'Auth0 par la connexion
 * demandée au départ.
 */
export const lastSignInInterceptor: HttpInterceptorFn = (request, next) =>
  next(request).pipe(
    tap((event) => {
      if (event instanceof HttpResponse && event.ok && isMeRead(request.method, request.url)) {
        const connection = readLastConnection();
        if (connection !== null && connection in METHOD_OF_CONNECTION) {
          writeLastSignIn(connection);
        }
      }
    }),
  );
