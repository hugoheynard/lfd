import {
  ChangeDetectionStrategy,
  Component,
  PLATFORM_ID,
  afterNextRender,
  inject,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { FoldLoadingStateComponent } from 'fold-ng';

import { AuthFacade } from '../../auth/auth.facade';
import { WORKSPACE_HOME_ROUTE } from '../../client/client-workspace-switch.service';
import { ClientCopyService } from '../../client/copy/client-copy.service';

/**
 * **`/connexion/code`** — l'adresse du bouton de l'e-mail d'invitation
 * (2026-10-09) : elle part aussitôt chez Auth0, sur la connexion par code.
 *
 * 🔴 **L'adresse invitée arrive dans le fragment** (`#dumont@…`), jamais dans
 * le chemin ni la requête : un fragment n'est envoyé à aucun serveur — ni
 * proxy, ni journal, ni `Referer`. On la souffle à Auth0 en `login_hint`,
 * pour que l'invité entre avec l'adresse qui porte sa société et non avec
 * celle qu'il tape d'habitude, qui lui ouvrait un compte vide (décidé par
 * Hugo le 2026-12-07). Un lien sans fragment part sans `login_hint`.
 *
 * Qui est déjà entré n'a rien à faire ici : on le dépose à l'accueil de son
 * espace, sans repasser par Auth0.
 */
@Component({
  selector: 'app-email-code-entry',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldLoadingStateComponent],
  templateUrl: './email-code-entry.html',
})
export class EmailCodeEntry {
  protected readonly t = inject(ClientCopyService).t;
  private readonly auth = inject(AuthFacade);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  constructor() {
    // Au navigateur seulement, une fois rendu : le pré-rendu n'a pas d'Auth0.
    afterNextRender(() => {
      if (this.browser) {
        this.leave();
      }
    });
  }

  private leave(): void {
    if (this.auth.isAuthenticated()) {
      void this.router.navigateByUrl(WORKSPACE_HOME_ROUTE);
      return;
    }
    this.auth.continueWithEmailCode(
      WORKSPACE_HOME_ROUTE,
      invitedEmail(this.route.snapshot.fragment),
    );
  }
}

/** L'adresse portée par le fragment, si c'en est une ; sinon rien à souffler. */
function invitedEmail(fragment: string | null): string | undefined {
  if (fragment === null) {
    return undefined;
  }
  let email: string;
  try {
    email = decodeURIComponent(fragment).trim();
  } catch {
    return undefined;
  }
  return email.includes('@') ? email : undefined;
}
