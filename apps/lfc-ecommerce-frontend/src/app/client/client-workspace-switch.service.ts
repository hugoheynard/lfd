import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';

import { ClientContext } from './client-context.service';
import { ClientWorkspace } from './client-workspace.service';
import { COMPANY_ONLY_ROUTES } from './nav/client-nav.service';
import { isOperationUrl } from './shop/operation-path';

/**
 * 🔴 LES DEUX ESPACES ONT LE MÊME ACCUEIL DEPUIS LE 2026-09-20, et c'est une
 * décision de parcours, pas une simplification de code.
 *
 * Une société atterrissait sur `/nouvelle-commande`. Le jour où `/bienvenue` a
 * appris à servir les trois états — visiteur, perso, pro avec ses deux portes —
 * ça a cessé d'être un choix pour devenir un défaut : un pro ne voyait JAMAIS
 * ses deux portes, puisqu'il ne passait pas par l'écran qui les porte. Deux
 * écrans posaient la même question, et il atterrissait sur celui qui la pose le
 * moins bien (Hugo : « je pense que la page nouvelle commande ne sert plus » —
 * elle sert encore, mais plus comme accueil).
 *
 * ⚠️ `/nouvelle-commande` N'EST PAS RETIRÉE pour autant : elle porte le carnet
 * d'adresses, les zones de livraison et leurs frais, et c'est là que mène la
 * porte du coursier. Elle est le dos de cette porte, plus son vestibule.
 */
export const COMPANY_HOME = '/bienvenue';

/** L'accueil du PERSO : l'équivalent de la commande pour quelqu'un sans maison (Hugo, 2026-09-17). */
export const PERSONAL_HOME = '/bienvenue';

/**
 * Où aller quand `/me` n'a pas dit l'espace À TEMPS.
 *
 * 🔴 **LA RAISON ÉCRITE ICI ÉTAIT FAUSSE** (corrigé le 2026-09-21). Elle
 * disait : « cet écran-là SAIT DIRE qu'il n'a pas pu lire le compte », et
 * pointait `/nouvelle-commande`. Cet écran ne dit rien de tel — c'est le SHELL
 * qui rend l'avis d'échec (`client-shell.html`, sous `access.state() ===
 * 'failed'`), et son propre commentaire explique pourquoi : « dans le shell et
 * pas dans un écran, la garde a pu renvoyer ailleurs que là où l'on allait,
 * c'est partout que des pages manquent, un seul endroit le dit ».
 *
 * Le repli n'avait donc aucune raison d'être ailleurs que les deux accueils, et
 * `/nouvelle-commande` n'existe plus. Le nom RESTE distinct de
 * {@link COMPANY_HOME} : c'est bien une troisième question — « on ne sait pas
 * encore » n'est ni « perso » ni « société » — et les confondre parce qu'elles
 * ont la même valeur ferait de cette égalité une hypothèse silencieuse.
 */
export const WORKSPACE_UNKNOWN_HOME = '/bienvenue';

/**
 * **L'entrée** : une adresse sans écran, que `workspaceHomeGuard` redirige vers
 * l'accueil de l'espace une fois `/me` relu. C'est la cible de la connexion.
 */
export const WORKSPACE_HOME_ROUTE = '/accueil';

/** Le détour qui fait remonter l'écran de destination à neuf (cf. `WorkspaceReload`). */
export const WORKSPACE_RELOAD_ROUTE = '/changement-d-espace';

/** La liste des commandes : là où l'on retombe en quittant UNE commande. */
export const ORDERS_LIST = '/mes-commandes';

/**
 * Les écrans qui montrent UNE commande : son QR de retrait, son tiroir, son
 * règlement. Une commande appartient à un espace ; changer d'espace en restant
 * dessus montrait la commande de l'ancien (Hugo, 2026-10-13, sur
 * `/mes-commandes/retrait/:id`). On retombe sur la liste du nouvel espace.
 */
const ORDER_SCOPED_SCREENS: readonly RegExp[] = [
  /^\/mes-commandes\/retrait\/[^/]+$/u,
  /^\/mes-commandes\/[^/]+$/u,
  /^\/reglement\/[^/]+$/u,
  /^\/commandes\/[^/]+$/u,
];

/**
 * **Où aller après avoir changé d'espace**, depuis l'adresse où l'on était.
 *
 * - depuis l'écran d'**une commande** (QR de retrait, tiroir, règlement), on
 *   va à la liste des commandes du nouvel espace ;
 * - depuis un **accueil** — celui de la société ou celui du perso —, on va à
 *   l'accueil du nouvel espace : les deux se correspondent, et rester sur
 *   `/nouvelle-commande` en perso ne serait pas l'équivalent ;
 * - depuis un **écran de société** en passant en perso, on va à l'accueil du
 *   perso : le menu le retire, et la garde le fermerait de toute façon ;
 * - depuis la **page d'une opération** en entrant dans une société, on va à
 *   l'accueil de la société : cette page peut être tout ce qu'un particulier
 *   voit de la boutique, jamais ce qu'un pro doit y trouver ;
 * - partout ailleurs, on **reste**, et l'écran se reconstruit.
 *
 * La requête et le fragment sont gardés quand on reste, ignorés pour décider.
 */
export function routeAfterSwitch(url: string, nowPersonal: boolean): string {
  const path = url.split(/[?#]/u)[0] ?? url;
  const home = nowPersonal ? PERSONAL_HOME : COMPANY_HOME;
  if (ORDER_SCOPED_SCREENS.some((pattern) => pattern.test(path))) {
    return ORDERS_LIST;
  }
  // Les deux accueils coïncident depuis le 2026-09-20 : la comparaison reste
  // écrite avec LES DEUX NOMS, parce que c'est bien « suis-je sur un accueil ? »
  // qu'elle pose. Les réduire à un seul parce qu'ils ont la même valeur ferait
  // de cette égalité une hypothèse silencieuse.
  if (path === COMPANY_HOME || path === PERSONAL_HOME) {
    return home;
  }
  if (!nowPersonal && isOperationUrl(path)) {
    return home;
  }
  if (
    nowPersonal &&
    COMPANY_ONLY_ROUTES.some((route) => path === route || path.startsWith(`${route}/`))
  ) {
    return home;
  }
  return url;
}

/**
 * **Changer d'espace, et que l'écran suive** (Hugo, 2026-09-17 : « quand je
 * switch d'espace pour me mettre en perso, ça devrait recharger la page »).
 *
 * `ClientContext.switchTo` ne fait que déclarer l'espace : les services qui le
 * lisent se relisent, mais l'écran monté garde ce qu'il avait calculé, et
 * l'adresse ne bouge pas même quand elle n'a plus de sens dans le nouvel
 * espace. Ce service est le geste complet, partagé par les deux menus.
 *
 * Il ne recharge PAS la page du navigateur : l'espace est enregistré par un
 * appel qui part en même temps, et un rechargement complet pourrait relire
 * `/me` avant qu'il n'ait abouti — donc revenir dans l'ancien espace.
 *
 * **L'écran ne suit qu'une bascule ACCEPTÉE** (lot c, 2026-11-05). Avant, il
 * partait au détour dès le choix, et un refus le laissait monté pour l'espace
 * refusé — sur l'accueil du perso, par exemple — pendant que l'espace
 * revenait en arrière. Une bascule refusée, ou remplacée par une plus
 * récente, ne déplace rien : la dernière demandée décide.
 *
 * Partir dès le geste a été écarté : l'écran de `to` (l'accueil du perso,
 * par exemple) se monterait avec la donnée de `from`, puis changerait à
 * l'acceptation, et un refus laisserait sur une adresse de l'espace refusé.
 * Le coût de l'attente est le seul PATCH : les lecteurs du contexte lisent
 * `to` PENDANT qu'il est en vol (`ClientContext.ahead`), si bien que
 * l'écran remonté trouve leur donnée prête.
 */
@Injectable({ providedIn: 'root' })
export class ClientWorkspaceSwitch {
  private readonly context = inject(ClientContext);
  private readonly workspace = inject(ClientWorkspace);
  private readonly router = inject(Router);

  async switchTo(value: string): Promise<void> {
    if (value === this.workspace.current()) {
      return;
    }
    if ((await this.context.switchTo(value)) !== 'accepted') {
      return;
    }
    const target = routeAfterSwitch(this.router.url, this.workspace.isPersonal());
    await this.router.navigateByUrl(WORKSPACE_RELOAD_ROUTE, { skipLocationChange: true });
    await this.router.navigateByUrl(target, { replaceUrl: true });
  }
}
