import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, type Route } from '@angular/router';

import { clientChrome, servedByClientShell } from './app';
import { OrderOpeningStore } from './client/shop/order-opening.store';
import { routes } from './app.routes';
import { companyWorkspaceGuard } from './client/client-workspace.guard';
import { ClientFeatureAccess } from './client/feature-access/client-feature-access.service';
import { DEFAULT_LEVELS } from './client/feature-access/feature-access.fixture';

/**
 * Le chrome PRO ne doit jamais s'enrouler autour d'un écran CLIENT.
 *
 * Ce test existe parce que la règle a été tenue par une liste d'adresses écrite
 * à la main, et qu'elle a dérivé au premier écran ajouté : la boutique cliente
 * héritait du rail, de l'en-tête et du lanceur mobile de l'ancienne app dès que
 * la personne était connectée.
 */
describe('Le chrome de l’app', () => {
  let router: Router;

  const at = async (url: string): Promise<boolean> => {
    await router.navigateByUrl(url);
    return servedByClientShell(router.routerState.snapshot.root);
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        // Les niveaux sont POSÉS, pas lus : la garde de boutique (retirée le
        // 2026-10-09) lisait l'API locale, et quand elle ne répondait pas, le repli attendait une session
        // Auth0 qui ne vient jamais en test — dépassement à 5 s, sur du code
        // inchangé (constaté le 2026-09-15, API de dev arrêtée).
        {
          provide: ClientFeatureAccess,
          useFactory: () => {
            const access = new ClientFeatureAccess();
            access.load = () => Promise.resolve();
            access.receive(DEFAULT_LEVELS);
            return access;
          },
        },
      ],
    });
    router = TestBed.inject(Router);
  });

  // Huit navigations vers des écrans chargés à la demande, dans un seul cas :
  // ~1 s seul, mais 5,24 s puis 5,27 s sous la charge de `pnpm test` à la
  // racine, le 2026-10-05 — deux échecs au délai par défaut de 5 s, sans
  // rien de cassé. Le délai est donc dit ici, pour ce cas seulement.
  const EVERY_SCREEN_TIMEOUT_MS = 20_000;

  it(
    'reconnaît TOUS les écrans clients, pas seulement ceux d’une liste',
    async () => {
      for (const url of [
        '/',
        // `/bienvenue` porte l'ACCUEIL PUBLIC depuis le 2026-09-16 ;
        // `/inscription` porte les trois champs qui y vivaient.
        '/bienvenue',
        '/inscription',
        '/connexion',
        '/nouvelle-commande',
        '/boutique',
        '/commande/panier',
        '/confirmation-de-commande',
      ]) {
        expect(await at(url), url).toBe(true);
      }
    },
    EVERY_SCREEN_TIMEOUT_MS,
  );

  /**
   * 🔴 UNE ADRESSE SERVIE UNE FOIS EST SERVIE POUR TOUJOURS. La boutique a
   * changé de place deux fois — `commande/boutique`, puis
   * `commande/boutique`, puis la racine le 2026-09-21. Les deux premières ont
   * été distribuées : un signet, un lien partagé, un e-mail de confirmation.
   *
   * ⚠️ Le test vise la CIBLE, pas seulement le fait que ça passe : une
   * redirection vers le mauvais écran répond `true` aussi.
   */

  /**
   * 🔴 UNE ADRESSE SERVIE UNE FOIS EST SERVIE POUR TOUJOURS. Le tunnel a changé
   * de forme deux fois en une semaine, et ces adresses sont parties dans des
   * signets, des liens partagés et des e-mails de confirmation.
   *
   * ⚠️ Le test vise la CIBLE, pas seulement le fait que ça passe : sans
   * redirection, une adresse périmée n'échoue PAS — elle tombe sur `**`, donc
   * sur l'accueil, en silence. C'est la panne que personne ne signale.
   */
  it('🔴 sert encore toutes les anciennes adresses du tunnel', async () => {
    const anciennes: readonly (readonly [string, string])[] = [
      ['/nouvelle-commande/boutique', '/boutique'],
      ['/commande/boutique', '/boutique'],
      // Le panier n'est plus un écran : ses adresses mènent au rayon, d'où il
      // s'ouvre d'un geste.
      ['/nouvelle-commande/panier', '/boutique'],
      ['/commande/panier', '/boutique'],
      // L'écran du mode de service a disparu : ses questions sont des dialogues.
      ['/nouvelle-commande', '/bienvenue'],
      // « Mon espace » s'est fondu dans l'accueil.
      ['/mon-espace', '/bienvenue'],
      ['/nouvelle-commande/confirmee', '/confirmation-de-commande'],
      ['/commande/confirmee', '/confirmation-de-commande'],
      ['/nouvelle-commande/reglement/cmd_1', '/reglement/cmd_1'],
      ['/commande/reglement/cmd_1', '/reglement/cmd_1'],
    ];
    // Le réglage donné, jamais lu : une API locale ouverte ferait la réponse.
    TestBed.inject(OrderOpeningStore).receive({ ordersOpenToB2b: true, ordersOpenToB2c: true });
    for (const [ancienne, cible] of anciennes) {
      expect(await at(ancienne), ancienne).toBe(true);
      expect(router.url, ancienne).toBe(cible);
    }
  });

  /**
   * `/mes-factures` a sa page depuis le 2026-10-21 (plan
   * `plan-page-mes-factures.md`) : ce n'est plus une redirection vers le
   * dossier, et c'est un écran de société.
   */
  it('/mes-factures est une page, gardée comme un écran de société', () => {
    const all = (list: readonly Route[]): readonly Route[] =>
      list.flatMap((route) => [route, ...all(route.children ?? [])]);
    const route = all(routes).find((candidate) => candidate.path === 'mes-factures');
    expect(route?.redirectTo).toBeUndefined();
    expect(route?.loadComponent).toBeDefined();
    expect(route?.canActivate).toContain(companyWorkspaceGuard);
  });

  /** Régression : le chrome pro paraissait un éclair au chargement (2026-10-28). */
  it('ne peint pas le chrome pro avant la première navigation', () => {
    const router = TestBed.inject(Router);

    expect(router.navigated).toBe(false);
    expect(clientChrome(router)).toBe(true);
  });

  it('une adresse inconnue retombe côté client, pas dans l’ancien chrome', async () => {
    expect(await at('/rien-du-tout')).toBe(true);
  });
});
