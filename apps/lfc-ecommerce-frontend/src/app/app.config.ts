import {
  type ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideRouter, TitleStrategy } from '@angular/router';
import { provideFoldAppShellLabels, provideFoldCommonLabels, provideFoldToasts } from 'fold-ng';

import { routes } from './app.routes';
import { AUTH_CONFIG } from './auth/auth.config';
import { ClientFeatureAccess } from './client/feature-access/client-feature-access.service';
import { SHOP_COPY_STARTUP_BUDGET_MS, ShopCopyLoader } from './client/copy/shop-copy-loader';
import { ShelfRefreshOnReturn } from './client/shop/shelf-refresh-on-return.service';
import { workspaceInterceptor } from './client/client-workspace.interceptor';
import { sessionExpiredInterceptor } from './auth/session-expired';
import { identityConflictInterceptor } from './auth/identity-conflict';
import { lastSignInInterceptor } from './auth/last-sign-in';
import { invitationExpiredInterceptor } from './auth/invitation-expired';
import { refusedIntentKeyInterceptor } from './client/gesture-intents';
import { ADDRESS_WRITER, LFD_NOTIFY } from '@lfd/b2b-ui/panel';

import { AddressesService } from './legacy/entreprises/addresses.service';
import { NotifyService } from './notify.service';
import { provideAuth } from './auth/auth.providers';
import { workspaceUnreachableInterceptor } from './client/workspace-unreachable';
import { provideSignOutForgetting } from './client/sign-out/sign-out-forgetting';
import { ClientTitleStrategy } from './client/client-title.strategy';
import {
  provideNewVersionWatch,
  provideSentry,
  provideStaleBundleReload,
  provideWebVitals,
} from '@lfd/front-ops';

/** L'identifiant de CE front dans la topologie OPS — la couture avec la carte. */
const OPS_NODE = 'b2b-front';

// App **browser-only** (déployée en statique sur Cloudflare Pages, pas de SSR) :
// HttpClient en mode `fetch` (pas de polyfill xhr2), et Auth0 fourni directement
// ici — le SDK n'est pas isomorphe mais il n'y a plus de rendu serveur à ménager.
export const appConfig: ApplicationConfig = {
  providers: [
    // Les quatre mots que fold dit de lui-même, traduits UNE fois. Sans ce
    // fournisseur, chaque champ répétait `optionalLabel="facultatif"` (25 fois
    // dans 9 fichiers), et « More information » partait en anglais au lecteur
    // d'écran sur chaque bulle d'aide.
    provideFoldCommonLabels({
      optional: 'facultatif',
      info: 'En savoir plus',
      clear: 'Effacer',
      loading: 'Chargement…',
    }),
    // Le lien d'évitement et le nom du tiroir mobile de `fold-app-shell`
    // (fold 0.34.0) : leurs défauts sont anglais.
    // Ici, pour le shell pro (`app.html`), en français seul ; la boutique
    // passe `[skipLinkLabel]` traduit dans `client-shell.html`, qui gagne.
    provideFoldAppShellLabels({ skipLink: 'Aller au contenu', drawer: 'Menu' }),
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    // L'onglet suit la langue choisie (RGAA 8.6) — `client-title.strategy.ts`.
    { provide: TitleStrategy, useExisting: ClientTitleStrategy },
    // L'espace de travail déclaré sur chaque requête vers l'API, une fois connu
    // (`documentation/comptes-client/espace-de-travail.md`).
    provideHttpClient(
      withFetch(),
      withInterceptors([
        workspaceInterceptor,
        // Après l'espace : il lit l'en-tête posé pour savoir quel espace est refusé.
        workspaceUnreachableInterceptor,
        identityConflictInterceptor,
        lastSignInInterceptor,
        invitationExpiredInterceptor,
        sessionExpiredInterceptor,
        refusedIntentKeyInterceptor,
      ]),
    ),
    provideAuth(),
    // L'oubli à la déconnexion : branché ici, la façade d'auth ne connaît pas le client.
    provideSignOutForgetting(),
    // Les niveaux de l'accès aux fonctionnalités (le seul mandat client depuis
    // le 2026-10-09), lus au DÉMARRAGE et sans attendre la réponse : le premier
    // écran se dessine tout de suite.
    provideAppInitializer(() => {
      void inject(ClientFeatureAccess).load();
    }),
    // Les textes publiés de la langue courante, ATTENDUS avant le premier
    // dessin — au plus 300 ms : un texte qui changerait sous les yeux au
    // premier chargement se verrait (plan `plan-textes-de-la-boutique.md`,
    // §10). Au-delà, la boutique démarre avec le texte du code.
    provideAppInitializer(() => inject(ShopCopyLoader).start(SHOP_COPY_STARTUP_BUDGET_MS)),
    // Le rayon relu au retour sur l'onglet, panier vide seulement (lot C4 du
    // cache du catalogue) : une photo d'une heure ne se montre plus à qui revient.
    provideAppInitializer(() => {
      inject(ShelfRefreshOnReturn).listen();
    }),
    // Toasts d'opération (succès/échec) : succès bref, erreur sticky (défauts fold).
    provideFoldToasts({}),
    // Le port de retour d'opération de `@lfd/b2b-ui` : les panneaux de la lib
    // annoncent succès et échec sans rien savoir de nos toasts ni du filtrage
    // d'erreurs de `@lfd/endpoints`.
    { provide: LFD_NOTIFY, useExisting: NotifyService },
    // L'écriture d'adresse, côté CLIENT : `/companies/:id/…`, murée par
    // l'adhésion de la personne à l'entreprise.
    { provide: ADDRESS_WRITER, useExisting: AddressesService },
    // Ce que les vraies personnes vivent, renvoyé à notre API : la sonde dit
    // que ce front est SERVI, ces trois mesures disent s'il est utilisable.
    provideWebVitals(OPS_NODE, AUTH_CONFIG.apiBaseUrl),
    // Ce qui casse dans leur navigateur, et qui ne laisse aucune trace chez
    // nous — ni 5xx, ni ligne de journal : une page blanche et quelqu'un qui
    // s'en va. Sans DSN, rien n'est branché, et le SDK n'est même pas chargé.
    ...provideSentry({
      dsn: AUTH_CONFIG.sentryDsn,
      release: AUTH_CONFIG.appRevision,
      front: OPS_NODE,
    }),
    // Un onglet ouvert avant un déploiement demande des morceaux retirés : il
    // se recharge une fois, au lieu d'un écran qui ne s'ouvre plus.
    provideStaleBundleReload(),
    // Une version neuve en ligne se prend à la navigation suivante
    // (documentation/ci-cd/plan-nouvelle-version-des-fronts.md).
    provideNewVersionWatch(),
  ],
};
