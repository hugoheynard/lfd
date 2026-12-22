import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  CollectionMeansName,
  ActivationGate,
  CompanyView,
  CustomerBankAccountView,
  GateLevel,
  MintBlocker,
} from '@lfd/contracts';
import { FoldPanelHostService } from 'fold-ng';
import { afterEach, vi } from 'vitest';

import { AccountService, type AccountStatus } from '../../../account/account.service';
import { AuthFacade } from '../../../auth/auth.facade';
import { ClientActivation } from '../../client-activation.service';
import { ClientBankAccount } from '../../client-bank-account.service';
import { ClientChrome } from '../../client-chrome.service';
import { ClientMandate } from '../../client-mandate.service';
import { FR } from '../../copy/fr';
import { ClientFeatureAccess } from '../../feature-access/client-feature-access.service';
import { DEFAULT_LEVELS } from '../../feature-access/feature-access.fixture';
import { ProOnboarding } from '../../pro-onboarding.service';
import {
  asRole,
  collectionMeansWith,
  matchMediaAt,
  openedPanel,
  PROFILE,
  TOMMEUSES,
} from '../account.fixture';
import { IdentityPanel } from '../identity/identity-panel/identity-panel';
import { ContactEditPanel } from '../users/contact-edit-panel/contact-edit-panel';
import { ComptePage } from './compte-page';

/** Ce que le test fait croire à l'écran : qui est entré, et ce que `/me` a rendu. */
interface Situation {
  readonly authenticated?: boolean;
  readonly status?: AccountStatus;
  /** Le drapeau `customerMandate` — fermé par défaut, comme au catalogue. */
  readonly mandate?: GateLevel;
  /** Le RIB que ses cartes ont lu — aucun par défaut. */
  readonly bank?: CustomerBankAccountView | null;
  /** Le verdict d'activation lu — aucun par défaut, comme une lecture en échec. */
  readonly gate?: ActivationGate | null;
  /** Les mentions qui empêchent de générer le mandat — aucune par défaut. */
  readonly mintBlockers?: readonly MintBlocker[];
  /** Un site atteint par héritage (S6), où l'espace est entré — aucun par défaut. */
  readonly site?: CompanyView;
  /** Le moyen d'encaissement lu — aucun par défaut, comme une lecture pas encore faite. */
  readonly means?: CollectionMeansName | null;
}

/** Un RIB enregistré, sans IBAN : la lecture n'en rend que `last4`. */
const RIB: CustomerBankAccountView = {
  holder: 'SAS Les Tommeuses',
  holderLegalForm: 'SAS',
  addressLine1: '12 rue des Alpages',
  addressLine2: '',
  postalCode: '73150',
  city: 'Val d’Isère',
  countryCode: 'FR',
  bic: 'CEPAFRPP751',
  last4: '1906',
};

/** Les relectures de `/me` et les connexions demandées par l'écran. */
let loads = 0;
let signIns: string[] = [];

function boot(
  companies: readonly CompanyView[],
  {
    authenticated = true,
    status = 'ready',
    mandate = 'closed',
    bank = null,
    gate = null,
    means = null,
    mintBlockers = [],
    site,
  }: Situation = {},
): ComponentFixture<ComptePage> {
  loads = 0;
  signIns = [];
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [ComptePage],
    providers: [
      provideRouter([]),
      {
        provide: AccountService,
        useValue: {
          companies: () => companies,
          profile: () => PROFILE,
          status: () => status,
          account: () => ({
            profile: PROFILE,
            companies,
            reachableSites:
              site === undefined
                ? []
                : [
                    {
                      company: site,
                      via: { companyId: 'cmp_principal', name: 'Maison mère' },
                      canReadBilling: true,
                    },
                  ],
            navPrefs: { catalogueView: null, workspace: site?.id ?? null },
          }),
          workspaceWrite: () => null,
          load: (): void => {
            loads += 1;
          },
        },
      },
      {
        provide: AuthFacade,
        useValue: {
          isLoading: () => false,
          isAuthenticated: () => authenticated,
          continueWithEmailCode: (target: string): void => {
            signIns.push(target);
          },
        },
      },
      // Les cartes RIB ont leur propre suite : ici, un RIB lu, absent sauf mention.
      {
        provide: ClientBankAccount,
        useValue: {
          status: signal('ready'),
          account: signal(bank),
          ensure: (): void => undefined,
          reload: (): Promise<void> => Promise.resolve(),
        },
      },
      // Les cartes mandat ont leur propre suite : ici, aucun mandat en cours.
      {
        provide: ClientMandate,
        useValue: {
          status: signal('ready'),
          mandate: signal(null),
          issuerScheme: signal(null),
          mintBlockers: signal(mintBlockers),
          ensure: (): void => undefined,
          reload: (): Promise<void> => Promise.resolve(),
        },
      },
      // Le verdict d'activation a sa propre suite : ici, celui que le test pose.
      {
        provide: ClientActivation,
        useValue: { gate: signal(gate), follow: (): void => undefined },
      },
      // Le moyen d'encaissement a sa propre suite : ici, celui que le test pose.
      collectionMeansWith(means),
      // La carte « Compléter mon dossier » a sa propre suite : ici, le dossier existe.
      { provide: ProOnboarding, useValue: { needsDossier: () => false } },
    ],
  });
  if (mandate === 'open') {
    TestBed.inject(ClientFeatureAccess).receive({ ...DEFAULT_LEVELS, customerMandate: 'open' });
  }
  const fixture = TestBed.createComponent(ComptePage);
  fixture.detectChanges();
  return fixture;
}

/** Les huit sections, dans l'ordre du sommaire — « Mes factures » a sa page depuis le 2026-10-21. */
const SECTIONS = [
  'identity',
  'users',
  'kbis',
  'addresses',
  'bank',
  'payment',
  'preferences',
  'data',
] as const;

/**
 * 🔴 **Cet écran était le dossier d'une autre maison.** « Brasserie Marchand »,
 * son SIRET, son KBIS « vérifié par Léa », ses cinq utilisateurs, son mandat
 * SEPA — tout écrit en dur. Il lit désormais `GET /me`.
 */
afterEach(() => {
  TestBed.inject(FoldPanelHostService).dismissAll();
  vi.unstubAllGlobals();
});

describe('ComptePage', () => {
  let fixture: ComponentFixture<ComptePage>;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  beforeEach(() => {
    fixture = boot([TOMMEUSES]);
  });

  /**
   * En pile, le bandeau fixe mangeait 338 px sur 812 et laissait 410 px au
   * contenu (mesuré le 2026-09-14). L'écran le reprend dans sa page pour qu'il
   * défile, la carte amarrée — et le rend à la bande en partant.
   */
  it('reprend son bandeau dans la page en pile, la carte amarrée, et le rend en partant', () => {
    const chrome = TestBed.inject(ClientChrome);
    expect(chrome.bandNarrow()).toBe(false);
    expect(el().querySelector('.narrow-pin app-account-card')).not.toBeNull();

    fixture.destroy();
    expect(chrome.bandNarrow()).toBe(true);
  });

  it('donne huit sections, et un sommaire qui pointe LEURS ancres', () => {
    // Le sommaire fait défiler, il ne change pas d'écran : une entrée qui
    // pointerait une ancre absente mènerait nulle part.
    const anchors = Array.from(el().querySelectorAll('.summary-link')).map((a) =>
      a.getAttribute('href')?.slice(1),
    );
    expect(anchors.length).toBe(8);
    // « Mes informations » a quitté Mon compte pour l'en-tête (2026-09-14).
    expect(el().querySelector('#compte-profile')).toBeNull();
    for (const anchor of anchors) {
      expect(el().querySelector(`#${anchor}`)).not.toBeNull();
    }
  });

  /**
   * Régression : `href="#ancre"` se résolvait contre `<base href="/">` et
   * menait à `/#compte-payment`, l'accueil (production, 2026-10-22).
   */
  it('un lien du sommaire descend à sa section, sans quitter la page', () => {
    // jsdom n'implémente pas `scrollIntoView` : la section reçoit le sien.
    const section = el().querySelector<HTMLElement>('#compte-payment');
    const scrollIntoView = vi.fn();
    if (section !== null) {
      section.scrollIntoView = scrollIntoView;
    }
    const link = el().querySelector<HTMLAnchorElement>('.summary-link[href="#compte-payment"]');
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });

    link?.dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  /**
   * Deux cartes par section, et le CSS de la page n'en affiche qu'une au pli.
   * L'ancre reste sur la SECTION : le sommaire mène au même endroit aux deux
   * largeurs.
   */
  it('rend une carte bureau et une carte mobile dans chaque section, sous son ancre', () => {
    for (const key of SECTIONS) {
      const section = el().querySelector(`section#compte-${key}`);
      expect(section?.querySelectorAll(`app-${key}-desk-card.desk`).length).toBe(1);
      expect(section?.querySelectorAll(`app-${key}-mobile-card.mobile`).length).toBe(1);
      expect(section?.querySelector('[id]')).toBeNull();
    }
  });

  /**
   * `le-profil-et-l-ouverture-de-compte-pro.md`, « La porte pro » : sous le niveau où l'on commande,
   * règlement et préférences disparaissent — et le sommaire se renumérote sur
   * ce qui reste, sans trou ni ancre morte.
   */

  /**
   * `rib-client.md` §1 : le RIB n'appartient qu'au détenteur et au
   * rôle comptable. Aux autres, ni carte ni entrée de sommaire — et le sommaire
   * se renumérote sans trou.
   */
  it('ne montre le RIB qu’aux rôles `owner`, `admin` et `billing`', () => {
    for (const role of ['owner', 'admin', 'billing'] as const) {
      fixture = boot([asRole(role)]);
      expect(el().querySelector('#compte-bank app-bank-desk-card')).not.toBeNull();
      expect(el().querySelector('#compte-bank app-bank-mobile-card')).not.toBeNull();
    }
    for (const role of ['orders'] as const) {
      fixture = boot([asRole(role)]);
      const links = Array.from(el().querySelectorAll('.summary-link'));
      expect(el().querySelector('#compte-bank')).toBeNull();
      expect(links.map((a) => a.getAttribute('href'))).not.toContain('#compte-bank');
      expect(links.length).toBe(7);
      expect(links.at(-1)?.querySelector('.summary-num')?.textContent).toBe('07');
    }
  });

  /**
   * `le-mandat-cote-client.md` : la carte mandat exige le rôle du
   * RIB, un RIB enregistré ET le drapeau ouvert. Elle suit le RIB — même rangée
   * au bureau, panneau suivant en pile — et le sommaire la compte.
   */
  describe('le mandat SEPA', () => {
    const anchors = (): (string | undefined)[] =>
      Array.from(el().querySelectorAll('.summary-link')).map((a) =>
        a.getAttribute('href')?.slice(1),
      );

    it('se montre juste après le RIB, sur sa rangée, et le sommaire se renumérote avec lui', () => {
      for (const role of ['owner', 'billing'] as const) {
        fixture = boot([asRole(role)], { mandate: 'open', bank: RIB });

        const section = el().querySelector('section#compte-mandate');
        expect(section?.querySelectorAll('app-mandate-desk-card.desk').length).toBe(1);
        expect(section?.querySelectorAll('app-mandate-mobile-card.mobile').length).toBe(1);
        // Dans le rail, le panneau qui suit immédiatement celui du RIB.
        expect(el().querySelector('section#compte-bank + section#compte-mandate')).not.toBeNull();
        expect(el().querySelector('section#compte-bank')?.classList).toContain('paired');

        const shown = anchors();
        expect(shown.length).toBe(9);
        expect(shown.indexOf('compte-mandate')).toBe(shown.indexOf('compte-bank') + 1);
        expect(
          Array.from(el().querySelectorAll('.summary-num')).map((n) => n.textContent),
        ).toContain('09');
        expect(el().querySelector('.rail-foot .rail-count')?.textContent?.trim()).toBe('1/9');
      }
    });

    it('reste absent tant que le drapeau est fermé — le RIB reprend toute sa rangée', () => {
      fixture = boot([TOMMEUSES], { mandate: 'closed', bank: RIB });

      expect(el().querySelector('#compte-mandate')).toBeNull();
      expect(anchors()).not.toContain('compte-mandate');
      expect(anchors().length).toBe(8);
      expect(el().querySelector('section#compte-bank')?.classList).not.toContain('paired');
    });

    it('reste absent pour un client au virement : rien à signer, rien ne sera prélevé', () => {
      fixture = boot([TOMMEUSES], { mandate: 'open', bank: RIB, means: 'bank_transfer' });

      expect(el().querySelector('#compte-mandate')).toBeNull();
      expect(anchors()).not.toContain('compte-mandate');
      expect(anchors().length).toBe(8);
    });

    it('reste absent pour un client à la carte par lien : chaque facture porte son lien', () => {
      fixture = boot([TOMMEUSES], { mandate: 'open', bank: RIB, means: 'card_link' });

      expect(el().querySelector('#compte-mandate')).toBeNull();
      expect(anchors()).not.toContain('compte-mandate');
    });

    it('reste absent sans RIB enregistré, même drapeau ouvert', () => {
      fixture = boot([TOMMEUSES], { mandate: 'open', bank: null });

      expect(el().querySelector('#compte-mandate')).toBeNull();
      expect(anchors()).toContain('compte-bank');
      expect(anchors().length).toBe(8);
    });

    it('reste absent aux rôles qui ne voient pas le RIB, même drapeau ouvert et RIB lu', () => {
      for (const role of ['orders'] as const) {
        fixture = boot([asRole(role)], { mandate: 'open', bank: RIB });

        expect(el().querySelector('#compte-mandate')).toBeNull();
        expect(anchors()).not.toContain('compte-mandate');
        expect(anchors().length).toBe(7);
      }
    });
  });

  /** En pile, neuf tirets ne se comptent pas : la pastille dit le rang en chiffres. */
  it('dit le rang du panneau dans une pastille « 1/N », et le libelle', () => {
    const count = el().querySelector('.rail-foot .rail-count');
    const total = el().querySelectorAll('.summary-link').length;

    expect(count?.textContent?.trim()).toBe(`1/${total}`);
    expect(count?.getAttribute('aria-live')).toBe('polite');
    expect(count?.getAttribute('aria-label')).toBe(`Section 1 sur ${total}`);
  });

  /**
   * Deux exemplaires, un par largeur : dans l'aside collant sous le sommaire au
   * bureau, sous le rail en pile. Le CSS masque l'autre (`display: none`).
   */
  it('pose la carte contact dans l’aside du bureau, et sous le rail en pile — jamais dedans', () => {
    expect(el().querySelector('aside.aside > nav.summary + app-support-card')).not.toBeNull();
    expect(el().querySelector('.main > app-support-card.support')).not.toBeNull();
    expect(el().querySelectorAll('app-support-card').length).toBe(2);
    expect(el().querySelector('fold-well app-support-card')).toBeNull();
  });

  /** En pile, la colonne à hauteur d'écran ne vaut que pour le dossier. */
  it('ne borne la page à l’écran que lorsque le dossier est affiché', () => {
    expect((fixture.nativeElement as HTMLElement).classList).toContain('dossier');

    fixture = boot([]);
    expect((fixture.nativeElement as HTMLElement).classList).not.toContain('dossier');
  });

  it('porte l’identité légale de LA société, pas celle d’une maquette', () => {
    const shown = el().textContent ?? '';

    expect(shown).toContain('SAS Les Tommeuses');
    expect(shown).toContain('81245678900021');
    expect(shown).not.toContain('Marchand');
  });

  /**
   * Régression (2026-09-14) : sans entrée, l'écran empilait la carte de dossier
   * au-dessus de sept cartes de compte vides. Il ne montre plus que de quoi entrer.
   */
  it('à qui n’est pas entré, ne montre que de quoi se connecter', () => {
    fixture = boot([], { authenticated: false, status: 'idle' });

    expect(el().textContent).toContain(FR.account.signedOutTitle);
    expect(el().querySelectorAll('.summary-link').length).toBe(0);
    expect(el().querySelector('app-account-card')).toBeNull();

    const signIn = Array.from(el().querySelectorAll('button')).find((b) =>
      (b.textContent ?? '').includes(FR.account.signIn),
    );
    signIn?.click();
    expect(signIns).toEqual(['/mon-compte']);
  });

  /**
   * Régression (2026-09-14) : une lecture de `/me` en échec s'affichait « Compte
   * non reconnu, connectez-vous » — à quelqu'un de connecté, pendant que l'API
   * redémarrait. C'est un échec, et on peut réessayer.
   */
  it('dit l’échec de lecture, et relit au clic', () => {
    fixture = boot([], { status: 'error' });

    expect(el().textContent).toContain(FR.account.loadFailedTitle);
    expect(el().textContent).not.toContain(FR.account.cardUnknown);

    const retry = Array.from(el().querySelectorAll('button')).find((b) =>
      (b.textContent ?? '').includes(FR.account.loadRetry),
    );
    retry?.click();
    expect(loads).toBe(1);
  });

  /** Connecté sans société : la carte de dossier, et pas le compte vide en dessous. */
  it('sans société, ne montre pas les cartes de compte', () => {
    fixture = boot([]);

    expect(el().querySelectorAll('.summary-link').length).toBe(0);
    expect(el().querySelector('app-account-card')).toBeNull();
    expect(el().querySelector('app-identity-desk-card')).toBeNull();
  });
  /**
   * Doc `mon-compte-ce-qui-manque.md`, « La forme » : comme la fiche staff, une
   * synthèse en tête avec un raccourci par élément, et un encart dans chaque
   * carte concernée.
   */
  describe('ce qui manque au dossier', () => {
    const MISSING: ActivationGate = {
      canActivate: false,
      blocking: ['identite_legale', 'telephone'],
      checklist: [{ piece: 'kbis', blocking: false, done: true }],
    };
    const COPY = FR.account.completion;

    /**
     * Régression S6 : dans un site atteint, le rôle vaut `admin` (plafonné) et
     * le RIB ne s'y gère pas ; la synthèse ne doit pas y réclamer le RIB ni les
     * mentions du mandat, même drapeau ouvert, RIB lu et mentions manquantes.
     */
    it('dans un site atteint, ne réclame ni le RIB ni les mentions du mandat', () => {
      const situation = {
        mandate: 'open',
        bank: RIB,
        mintBlockers: ['holder_legal_form_missing', 'siren_missing'],
      } as const;
      fixture = boot([TOMMEUSES], situation);
      const steps = (): string =>
        el().querySelector('lfd-company-activation-checklist')?.textContent ?? '';
      expect(steps()).toContain(COPY.items.bank.title);

      fixture = boot([], { ...situation, site: { ...asRole('admin'), id: 'cmp_site' } });
      expect(steps()).not.toContain(COPY.items.bank.title);
      expect(steps()).not.toContain(COPY.items.identity.title);
    });

    it('ne montre aucune synthèse sans verdict lu', () => {
      expect(el().querySelector('lfd-company-activation-checklist')).toBeNull();
      expect(el().querySelector('app-completion-callout fold-callout')).toBeNull();
    });

    it('ne montre aucune synthèse quand rien ne manque', () => {
      fixture = boot([TOMMEUSES], {
        gate: { canActivate: false, blocking: [], checklist: [] },
      });
      expect(el().querySelector('lfd-company-activation-checklist')).toBeNull();
    });

    it('annonce le nombre d’éléments en tête, au-dessus des cartes', () => {
      fixture = boot([TOMMEUSES], { gate: MISSING });

      // La ligne repliée du téléphone s'intercale entre l'encart et les cartes.
      const synthesis = el().querySelector(
        '.page > lfd-company-activation-checklist + .completion-fold + .body',
      );
      expect(synthesis).not.toBeNull();
      expect(el().querySelector('.completion-head')?.textContent?.trim()).toBe(
        COPY.count.replace('{n}', '2'),
      );
      expect(el().querySelectorAll('lfd-company-activation-checklist .step').length).toBe(2);
    });

    it('ne dit « empêche l’activation » que sur une société en attente', () => {
      fixture = boot([TOMMEUSES], { gate: MISSING });
      expect(el().querySelector('lfd-company-activation-checklist')?.textContent).not.toContain(
        'Empêche l’activation',
      );

      fixture = boot([{ ...TOMMEUSES, status: 'pending' }], { gate: MISSING });
      expect(el().querySelector('lfd-company-activation-checklist')?.textContent).toContain(
        'Empêche l’activation',
      );
    });

    it('un raccourci ouvre le dialogue de la carte', () => {
      vi.stubGlobal('matchMedia', matchMediaAt(false));
      fixture = boot([TOMMEUSES], { gate: MISSING });

      const buttons = el().querySelectorAll<HTMLButtonElement>(
        'lfd-company-activation-checklist .step button',
      );
      expect(buttons[0]?.textContent?.trim()).toBe(COPY.items.identity.action);
      buttons[0]?.click();
      expect(openedPanel()?.component).toBe(IdentityPanel);

      TestBed.inject(FoldPanelHostService).dismissAll();
      buttons[1]?.click();
      expect(openedPanel()?.component).toBe(ContactEditPanel);
      expect(openedPanel()?.data).toMatchObject({ contactId: null });
    });

    it('pose un encart dans chaque carte concernée, et seulement là', () => {
      vi.stubGlobal('matchMedia', matchMediaAt(false));
      fixture = boot([TOMMEUSES], { gate: MISSING });

      for (const kind of ['desk', 'mobile']) {
        const identity = el().querySelector(`app-identity-${kind}-card app-completion-callout`);
        expect(identity?.querySelectorAll('li').length).toBe(1);
        expect(identity?.textContent).toContain(COPY.items.identity.title);
        const users = el().querySelector(`app-users-${kind}-card app-completion-callout`);
        expect(users?.textContent).toContain(COPY.items.telephone.title);
        expect(el().querySelector(`app-kbis-${kind}-card app-completion-callout li`)).toBeNull();
      }

      el()
        .querySelector<HTMLButtonElement>('app-identity-desk-card app-completion-callout button')
        ?.click();
      expect(openedPanel()?.component).toBe(IdentityPanel);
    });
  });
});
