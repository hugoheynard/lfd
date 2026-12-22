import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { type ActivatedRouteSnapshot, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { FoldSpinnerComponent } from 'fold-ng';

import { AccountService } from './account/account.service';
import { ClientShell } from './client/shell/client-shell';
import { AuthFacade } from './auth/auth.facade';

/**
 * L'écran courant est-il servi par le shell CLIENT ?
 *
 * On le DEMANDE au routeur au lieu de tenir une liste d'adresses : un fait
 * déduit de l'arbre de routes ne peut pas se désaccorder de l'arbre de routes.
 */
export function servedByClientShell(route: ActivatedRouteSnapshot): boolean {
  return route.component === ClientShell || route.children.some(servedByClientShell);
}

/**
 * L'écran se rend-il sans attendre Auth0 ? Avant la PREMIÈRE navigation,
 * l'arbre des routes est vide : {@link servedByClientShell} y répond « non »,
 * et une session Auth0 déjà connue ferait paraître le squelette de démarrage
 * un éclair avant la boutique. Rien n'est encore routé : on laisse passer.
 */
export function clientChrome(router: Pick<Router, 'navigated' | 'routerState'>): boolean {
  return !router.navigated || servedByClientShell(router.routerState.snapshot.root);
}

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, FoldSpinnerComponent],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly router = inject(Router);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      // L'identifiant de la navigation et non son adresse : la première mène
      // souvent à `/`, que `router.url` vaut déjà avant elle — un signal égal
      // ne relancerait pas `clientRoute`, qui resterait sur « rien de routé ».
      map((e) => e.id),
    ),
    { initialValue: 0 },
  );

  /**
   * Les écrans de l'app CLIENT portent leur PROPRE shell et n'attendent pas
   * Auth0. Le choix se fait sur la ROUTE, pas sur l'authentification.
   *
   * `url()` n'est pas lu pour sa valeur mais pour sa DÉPENDANCE : c'est lui qui
   * fait recalculer à chaque navigation, et l'état du routeur qui répond.
   */
  protected readonly clientRoute = computed(() => {
    this.url();
    return clientChrome(this.router);
  });

  protected readonly auth = inject(AuthFacade);
  /**
   * Injecté sans être lu : c'est ce qui instancie le service au démarrage de
   * l'app, et donc ce qui déclenche le chargement de `GET /me` dès qu'Auth0
   * confirme l'authentification.
   */
  protected readonly account = inject(AccountService);
}
