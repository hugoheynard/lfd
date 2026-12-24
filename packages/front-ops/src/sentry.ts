import { ErrorHandler, provideAppInitializer } from "@angular/core";
import type { EnvironmentProviders, Provider } from "@angular/core";

/**
 * **Ce qui casse dans le navigateur d'un client**, et qu'on n'apprenait jamais.
 *
 * Une erreur front ne laisse aucune trace chez nous : ni `5xx`, ni ligne de
 * journal, rien que la passerelle puisse voir. Elle produit une page blanche et
 * quelqu'un qui s'en va. C'est le seul angle mort que rien de ce qu'on a
 * construit ne couvre.
 *
 * ## Pourquoi un tiers ici, alors qu'on garde le reste chez nous
 *
 * Les *source maps*. Une pile Angular minifiée dit `t.n is not a function` dans
 * `chunk-A1B2.js:1:48210`. La rendre lisible suppose de stocker les source maps
 * par build et d'écrire un symbolicateur — pas un week-end, et le code le moins
 * réutilisable qu'on écrirait jamais.
 *
 * ## 🔴 Chargé À LA DEMANDE, et c'est non négociable
 *
 * Le SDK pèse ~110 ko et faisait dépasser le budget de bundle de cette app.
 * Autrement dit : l'outil qu'on ajoute pour mesurer le LCP l'aurait dégradé,
 * pour tout le monde, y compris ceux chez qui rien ne casse. Un outil
 * d'observation qui abîme ce qu'il observe ne vaut pas d'être installé.
 *
 * Il part donc dans son propre morceau, chargé **après** le démarrage — et
 * jamais téléchargé quand il n'y a pas de DSN, ce qui est le cas en
 * développement.
 *
 * Les erreurs levées avant son arrivée ne sont pas perdues : elles attendent en
 * file et sont rejouées. Ce sont justement les plus intéressantes — un runtime
 * qui explose au démarrage est exactement ce que `deploy-ok` ne sait pas voir.
 */

/** Combien d'erreurs on garde en attendant le SDK. Au-delà, la première casse suffit. */
const QUEUE_LIMIT = 10;

/**
 * Le gestionnaire d'erreurs, avant et après l'arrivée du SDK.
 *
 * Il ne dépend pas de Sentry : c'est ce qui permet de le fournir sans tirer le
 * paquet dans le bundle initial.
 */
class DeferredErrorHandler implements ErrorHandler {
  private delegate: ErrorHandler | null = null;
  private readonly waiting: unknown[] = [];

  handleError(error: unknown): void {
    // La console reste servie dans TOUS les cas : un développeur ne doit jamais
    // avoir à ouvrir un tableau de bord distant pour voir une pile locale.
    console.error(error);
    if (this.delegate !== null) {
      this.delegate.handleError(error);
      return;
    }
    if (this.waiting.length < QUEUE_LIMIT) {
      this.waiting.push(error);
    }
  }

  adopt(delegate: ErrorHandler): void {
    this.delegate = delegate;
    for (const error of this.waiting.splice(0)) {
      delegate.handleError(error);
    }
  }
}

/** Ce qu'il faut pour signaler une erreur utilement. */
export interface SentrySetup {
  readonly dsn: string;
  /**
   * 🔴 L'identité du **BUILD**, jamais celle de l'application.
   *
   * C'est la clé par laquelle Sentry rapproche une pile minifiée des *source
   * maps* téléversées au moment de la construction. Si elle ne change pas d'un
   * déploiement à l'autre, Sentry détient les cartes et **ne les applique
   * jamais** : on voit des piles illisibles sans savoir pourquoi, ce qui est le
   * pire des deux mondes — on croit l'outil branché.
   *
   * Donc la révision du dépôt (`APP_REVISION`, comme le backend), et surtout
   * pas un nom de front, qui serait constant à vie.
   */
  readonly release: string;
  /**
   * Quel front parle — posé en **étiquette**, pas en `release`.
   *
   * Les quatre fronts envoient dans le même projet Sentry ; sans cette
   * étiquette on ne saurait pas lequel a cassé. C'est le rôle qu'on faisait
   * jouer au `release` par erreur, et les deux ne sont pas interchangeables :
   * l'un identifie un code, l'autre une application.
   */
  readonly front: string;
}

export function provideSentry(setup: SentrySetup): readonly (Provider | EnvironmentProviders)[] {
  if (setup.dsn === "") {
    return [];
  }
  const handler = new DeferredErrorHandler();
  return [
    { provide: ErrorHandler, useValue: handler },
    provideAppInitializer(() => {
      // PAS d'`await` : attendre le SDK retarderait le premier rendu de tout le
      // monde pour une fonction dont personne n'a besoin dans les 200 premières
      // millisecondes.
      void load(setup, handler);
    }),
  ];
}

async function load(setup: SentrySetup, handler: DeferredErrorHandler): Promise<void> {
  const [Sentry, { NOTHING_PERSONAL }] = await Promise.all([
    import("@sentry/angular"),
    import("./sentry-privacy.js"),
  ]);
  Sentry.init({
    dsn: setup.dsn,
    release: setup.release,
    // Le front qui parle, en étiquette : quatre applications, un seul projet.
    initialScope: { tags: { front: setup.front } },
    // Une part seulement des traces : le forfait gratuit compte les spans, et
    // une boutique n'a pas besoin d'être tracée intégralement pour dire si elle
    // est lente.
    tracesSampleRate: 0.05,
    ...NOTHING_PERSONAL,
  });
  handler.adopt(Sentry.createErrorHandler());
}
