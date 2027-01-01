import { type ApplicationConfig, inject, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import {
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
  withRouterConfig,
} from '@angular/router';
import {
  provideFoldAppShellLabels,
  provideFoldCommonLabels,
  provideFoldDataTableLabels,
  provideFoldInlineConfirmLabels,
  provideFoldPanelLabels,
  provideFoldToasts,
} from 'fold-ng';

import {
  provideNewVersionWatch,
  provideSentry,
  provideStaleBundleReload,
  provideWebVitals,
} from '@lfd/front-ops';

import { APP_REVISION_VALUE, SENTRY_DSN_VALUE } from './api/api.env.generated';
import { B2B_API_BASE } from './api/api-config';
import { routes } from './app.routes';
import { ADDRESS_WRITER, LFD_NOTIFY } from '@lfd/b2b-ui/panel';

import { DeliveryZonesService } from './b2b/reglages/delivery-zones.service';
import {
  ZONE_DAY_WINDOWS,
  type ZoneDayWindowsReader,
} from './commandes/nouvelle-commande/zone-day-windows.reader';
import { AdminCompaniesService } from './comptes-clients/admin-companies.service';
import { NotifyService } from './notify.service';
import { provideAppIcons } from './shared/icons/app-icons';
import { provideStaffAuth } from './auth/auth.providers';
import { staffAuthInterceptor } from './auth/staff-auth.interceptor';
import { companyWritesInterceptor } from './comptes-clients/company-cache/company-writes.interceptor';
import { refusedIntentKeyInterceptor } from './shared/gesture-intents';

// App browser-only (pas de SSR — la suite est CSR). HttpClient en mode `fetch`
// pour appeler la surface `/admin/*` du backend B2B.
/** L'identifiant de CE front dans la topologie OPS — la couture avec la carte. */
const OPS_NODE = 'b2b-admin-front';

export const appConfig: ApplicationConfig = {
  providers: [
    // Le catalogue d'icônes du référentiel — il en apporte que fold n'a pas.
    provideAppIcons(),
    // Ce que l'équipe vit vraiment sur cet écran, et ce qui casse dans son
    // navigateur : deux choses qu'aucune sonde ne peut constater du dehors.
    //
    // 🔴 `B2B_API_BASE`, pas la valeur générée brute (2026-10-06) : seule la
    // première est remplacée en dev (`api-config.dev.ts`, fileReplacements).
    // La valeur brute envoyait les mesures du poste local à l'origine de
    // production lue dans le `.env` — `ERR_NAME_NOT_RESOLVED` à chaque page.
    provideWebVitals(OPS_NODE, B2B_API_BASE),
    ...provideSentry({
      dsn: SENTRY_DSN_VALUE,
      release: APP_REVISION_VALUE,
      front: OPS_NODE,
    }),
    // Un onglet ouvert avant un déploiement demande des morceaux retirés : il
    // se recharge une fois, au lieu de laisser croire au « compte bloqué »
    // (2026-09-28, aucun journal n'en gardait trace).
    provideStaleBundleReload(),
    // Une version neuve en ligne se prend à la navigation suivante, après les
    // gardes (un formulaire non enregistré peut encore retenir), sans bandeau
    // (Hugo, 2026-11-06 : « naviguer sans s'en rendre compte » ; remplace le
    // bandeau partout du 2026-10-14). Seules les routes `data.newVersion:
    // "banner"` (`/coursier`) gardent le bandeau et ne rechargent pas.
    provideNewVersionWatch(),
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
    // La confirmation sur place — celle que `fold-danger-zone` révèle sous un
    // bouton destructif. Ses défauts sont ANGLAIS : sans ce fournisseur, un
    // back-office entièrement français demande « Confirm / Cancel » au moment
    // précis où il faut être compris sans hésiter.
    provideFoldInlineConfirmLabels({
      confirm: 'Confirmer',
      cancel: 'Annuler',
      cancelAria: 'Annuler',
      busy: 'En cours…',
      group: 'Confirmation',
      secret: 'Saisissez pour confirmer',
      typePrompt: (match) => `Retapez « ${match} » pour confirmer`,
    }),
    // Le lien d'évitement et le nom du tiroir mobile de `fold-app-shell`
    // (fold 0.34.0) : leurs défauts sont anglais.
    provideFoldAppShellLabels({ skipLink: 'Aller au contenu', drawer: 'Menu' }),
    // La croix de chaque panneau et dialogue, lue « Close » sinon.
    provideFoldPanelLabels({ close: 'Fermer' }),
    // Les mots que `fold-data-table` dit aux lecteurs d'écran : ses défauts
    // sont anglais (« Select all », « Sort by … »), et chaque table du
    // back-office les annonçait ainsi.
    provideFoldDataTableLabels({
      selectAll: 'Tout sélectionner',
      selectRow: 'Sélectionner la ligne',
      sortBy: (column) => `Trier par ${column}`,
      loading: 'Chargement…',
      expandRow: 'Afficher le détail',
      collapseRow: 'Masquer le détail',
    }),
    provideBrowserGlobalErrorListeners(),
    // `withComponentInputBinding` : un segment de route arrive dans un `input()`
    // du composant, sans passer par `ActivatedRoute`. C'est ce qui permet à une
    // page de détail de se charger depuis son ADRESSE, donc de survivre à un
    // rafraîchissement et à un lien partagé.
    provideRouter(
      routes,
      withComponentInputBinding(),
      // Sans ça, un enfant de `comptes-clients/:id` ne verrait PAS le paramètre
      // du parent : `withComponentInputBinding` lit la route du composant, et
      // les paramètres ne descendent pas par défaut. Les quatre vues d'un compte
      // échoueraient à l'exécution sur un `input.required` non fourni — invisible
      // au build, visible au premier clic.
      withRouterConfig({ paramsInheritanceStrategy: 'always' }),
      // Un lien à `fragment` arrive sur sa section (« Régler la limite de
      // dépôt », 2026-10-24). L'ancre SEULEMENT : `scrollPositionRestoration`
      // reste au défaut, la restauration de position n'a pas été décidée.
      withInMemoryScrolling({ anchorScrolling: 'enabled' }),
    ),
    // Un seul point d'attache du jeton staff, pour que treize services n'aient
    // pas à s'en souvenir chacun (sept l'avaient oublié). Cf. `staff-auth.interceptor.ts`.
    // Le second fait relire les magasins de sociétés après toute écriture : cf.
    // `company-cache/company-writes.ts`.
    provideHttpClient(
      withFetch(),
      withInterceptors([
        staffAuthInterceptor,
        companyWritesInterceptor,
        refusedIntentKeyInterceptor,
      ]),
    ),
    // Session Auth0 propre à cette app. Cf. `auth.providers.ts`.
    provideStaffAuth(),
    // Toasts d'opération (succès/échec). Durées par défaut de fold : succès bref,
    // erreur **sticky** (à fermer, pas à rater).
    provideFoldToasts({}),
    // Le port de retour d'opération de `@lfd/b2b-ui` : les panneaux de la lib
    // annoncent succès et échec sans rien savoir de nos toasts ni du filtrage
    // d'erreurs de `@lfd/endpoints`.
    { provide: LFD_NOTIFY, useExisting: NotifyService },
    // L'écriture d'adresse, côté STAFF : `/admin/companies/:id/…`, sans mur —
    // un commercial n'est membre d'aucune des sociétés qu'il renseigne.
    { provide: ADDRESS_WRITER, useExisting: AdminCompaniesService },
    // Les fenêtres du jour d'une zone, que la saisie de commande propose quand
    // la zone génère les siennes (cf. `zone-day-windows.reader.ts`).
    {
      provide: ZONE_DAY_WINDOWS,
      useFactory: (): ZoneDayWindowsReader => {
        const zones = inject(DeliveryZonesService);
        return (postalCode, day) => zones.dayWindows(postalCode, day);
      },
    },
  ],
};
