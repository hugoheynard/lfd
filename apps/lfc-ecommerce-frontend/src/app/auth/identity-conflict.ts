import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject, Injectable, PLATFORM_ID, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { httpErrorCode, httpErrorMessage } from '@lfd/endpoints';
import { catchError, throwError } from 'rxjs';

import { AuthFacade } from './auth.facade';

/**
 * Le code que l'API rend quand une connexion — Google, code e-mail, mot de
 * passe — arrive sous l'adresse d'un compte qui se connecte par un AUTRE moyen
 * (`AccountExistsUnderAnotherSignInError`). Le message de l'API NOMME ce
 * moyen (« il se connecte avec Google ») : c'est lui que l'avis affiche, sans
 * quoi la personne doit essayer les trois au hasard.
 */
export const IDENTITY_LINK_REQUIRED = 'account.identity.link_required';

/** La trace qui survit à la déconnexion : l'aller-retour Auth0 recharge la page. */
const NOTICE_KEY = 'lfc-identity-link-required';

/**
 * **« Un compte existe déjà avec cette adresse »** — l'avis qu'on montre après
 * avoir fait sortir la personne.
 *
 * ## Pourquoi sortir, et pourquoi un avis qui survit
 *
 * Une session refusée par l'API n'ouvre rien : chaque écran prendrait
 * son propre 409. On déconnecte donc tout de suite — et la déconnexion Auth0
 * recharge l'application. L'avis est gardé dans le stockage de session pour
 * être lu APRÈS ce rechargement, par le shell, là où le visiteur atterrit.
 *
 * Le stockage peut être refusé (navigation privée) : l'avis se perd alors,
 * mais la sortie a lieu quand même — ce qui compte le plus.
 */
@Injectable({ providedIn: 'root' })
export class IdentityConflictNotice {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly raisedHere = signal(false);

  /**
   * L'avis à montrer, ou `null`. La chaîne vide est un avis sans message du
   * serveur : l'écran met alors sa phrase générale.
   *
   * Le message est celui de l'API, en français quelle que soit la langue
   * choisie, comme l'avis d'invitation expirée : l'enveloppe d'erreur ne
   * porte pas le moyen sous une forme qu'on pourrait traduire ici.
   */
  readonly pending = signal<string | null>(this.browser ? readNotice() : null);

  /**
   * Pose l'avis. Rend `true` la PREMIÈRE fois seulement : plusieurs requêtes
   * partent au chargement, et une seule doit déclencher la sortie.
   */
  raise(message: string): boolean {
    if (this.raisedHere()) {
      return false;
    }
    this.raisedHere.set(true);
    writeNotice(message);
    this.pending.set(message);
    return true;
  }

  dismiss(): void {
    writeNotice(null);
    this.pending.set(null);
  }
}

/**
 * Fait sortir la personne au premier refus `identity.link_required`, quel que
 * soit l'écran qui l'a reçu. L'erreur continue sa route : l'écran qui attendait
 * une réponse doit apprendre qu'il n'en aura pas.
 */
export const identityConflictInterceptor: HttpInterceptorFn = (request, next) => {
  const notice = inject(IdentityConflictNotice);
  const auth = inject(AuthFacade);
  return next(request).pipe(
    catchError((error: unknown) => {
      if (
        error instanceof HttpErrorResponse &&
        httpErrorCode(error) === IDENTITY_LINK_REQUIRED &&
        notice.raise(httpErrorMessage(error, ''))
      ) {
        auth.logout();
      }
      return throwError(() => error);
    }),
  );
};

function readNotice(): string | null {
  try {
    return sessionStorage.getItem(NOTICE_KEY);
  } catch {
    return null;
  }
}

function writeNotice(message: string | null): void {
  try {
    if (message !== null) {
      sessionStorage.setItem(NOTICE_KEY, message);
    } else {
      sessionStorage.removeItem(NOTICE_KEY);
    }
  } catch {
    // Stockage refusé : l'avis ne survivra pas au rechargement, la sortie si.
  }
}
