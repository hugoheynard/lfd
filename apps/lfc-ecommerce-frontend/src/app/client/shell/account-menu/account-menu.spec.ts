import { signal, type WritableSignal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PERSONAL_WORKSPACE, type CompanyView, type ProfileView } from '@lfd/contracts';
import { afterEach, vi } from 'vitest';

import { AccountService } from '../../../account/account.service';
import { AuthFacade } from '../../../auth/auth.facade';
import { ClientIdentity } from '../../client-identity.service';
import {
  provideWorkspace,
  workspaceDouble,
  type WorkspaceDouble,
} from '../../client-workspace.fixture';
import { ClientWorkspaceSwitch } from '../../client-workspace-switch.service';
import { FR } from '../../copy/fr';
import { PROFILE, TOMMEUSES } from '../../mon-compte/account.fixture';
import { ClientNav, type NavItem } from '../../nav/client-nav.service';
import { AccountMenu } from './account-menu';

interface Wire {
  recognised: WritableSignal<boolean>;
  profile: WritableSignal<ProfileView | null>;
  workspace: WorkspaceDouble;
  items: WritableSignal<readonly NavItem[]>;
  logouts: number;
}

let wire: Wire;

const MAISON_A: CompanyView = {
  ...TOMMEUSES,
  id: 'cmp_a',
  enseigne: 'Chalet Marmotte',
  raisonSociale: 'SAS Marmotte',
};
const MAISON_B: CompanyView = { ...TOMMEUSES, id: 'cmp_b', enseigne: '', raisonSociale: 'SAS B' };

/** Une destination, dans la forme que `ClientNav` rend au menu. */
function item(partial: Partial<NavItem> & Pick<NavItem, 'id' | 'label' | 'route'>): NavItem {
  return { ready: true, count: '', countShort: '', warn: false, ...partial };
}

const DESTINATIONS: readonly NavItem[] = [
  item({ id: 'shop', label: 'Boutique', route: '/boutique' }),
  item({
    id: 'orders',
    label: 'Commandes',
    route: '/mes-commandes',
    count: '3',
    countShort: '3',
  }),
  item({ id: 'baskets', label: 'Paniers récurrents', route: '/paniers-recurrents', ready: false }),
];

function boot(
  recognised = true,
  profile: ProfileView | null = PROFILE,
  companies: readonly CompanyView[] = [],
  current: string = PERSONAL_WORKSPACE,
): ComponentFixture<AccountMenu> {
  wire = {
    recognised: signal(recognised),
    profile: signal(profile),
    workspace: workspaceDouble(current, companies),
    items: signal(DESTINATIONS),
    logouts: 0,
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [AccountMenu],
    providers: [
      // `/mon-profil` doit EXISTER ici : le pied porte un `routerLink`, et un
      // clic navigue pour de bon — sans route, le routeur rejette en NG04002.
      provideRouter([{ path: 'mon-profil', children: [] }]),
      {
        provide: AuthFacade,
        useValue: {
          isAuthenticated: wire.recognised,
          logout: (): void => {
            wire.logouts += 1;
          },
        },
      },
      { provide: AccountService, useValue: { profile: wire.profile } },
      {
        provide: ClientIdentity,
        useValue: {
          firstName: signal('Camille'),
          fullName: signal('Camille Roux'),
          email: signal('camille@chaletmarmotte.fr'),
        },
      },
      {
        provide: ClientNav,
        useValue: { items: wire.items, current: signal('/boutique') },
      },
      provideWorkspace(wire.workspace),
      // La navigation de la bascule a sa propre suite : ici, on vérifie que le
      // menu la déclenche, et le choix arrive à l'espace par elle.
      {
        provide: ClientWorkspaceSwitch,
        useValue: {
          switchTo: (value: string): Promise<void> => {
            wire.workspace.choose(value);
            return Promise.resolve();
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(AccountMenu);
  fixture.detectChanges();
  return fixture;
}

const host = (fixture: ComponentFixture<AccountMenu>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

/**
 * Ouvre le panneau par son déclencheur.
 *
 * ⚠️ Le panneau est TOUJOURS dans le DOM — `fold-popover` le montre par l'API
 * `popover`, il ne le construit pas au clic. Son ouverture se lit donc sur
 * `aria-expanded`, que la directive de déclenchement pose, et jamais sur la
 * présence de l'élément.
 */
function openPanel(fixture: ComponentFixture<AccountMenu>): HTMLElement {
  trigger(fixture)?.click();
  fixture.detectChanges();
  const panel = host(fixture).querySelector<HTMLElement>('.panel');
  if (panel === null) {
    throw new Error('Pas de panneau.');
  }
  return panel;
}

const trigger = (fixture: ComponentFixture<AccountMenu>): HTMLButtonElement | null =>
  host(fixture).querySelector<HTMLButtonElement>('button.who');

const expanded = (fixture: ComponentFixture<AccountMenu>): string | null =>
  trigger(fixture)?.getAttribute('aria-expanded') ?? null;

/** Le texte de chaque élément retenu, détassé. */
const texts = (root: ParentNode, selector: string): string[] =>
  Array.from(root.querySelectorAll<HTMLElement>(selector)).map(
    (el) => el.textContent?.trim() ?? '',
  );

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AccountMenu — le déclencheur', () => {
  it('est un vrai bouton, nommé, qui annonce un menu', () => {
    const button = trigger(boot());

    expect(button?.getAttribute('aria-label')).toBe(`${FR.chrome.accountMenu} — Camille`);
    expect(button?.getAttribute('aria-haspopup')).toBe('menu');
  });

  /** La pastille porte l'ESPACE, pas la personne : c'est pour lui qu'on commande. */
  it('porte les initiales de l’espace, et le rôle sous son nom', () => {
    const fixture = boot(true, PROFILE, [MAISON_A], 'cmp_a');

    expect(host(fixture).querySelector('.who-chip')?.textContent?.trim()).toBe('CM');
    expect(host(fixture).querySelector('.who-space')?.textContent?.trim()).toBe('Chalet Marmotte');
    expect(host(fixture).querySelector('.who-person')?.textContent?.trim()).toBe(
      `Camille · ${FR.chrome.workspaceRolePro}`,
    );
  });

  it('en perso, la seconde ligne dit le compte perso', () => {
    expect(host(boot()).querySelector('.who-person')?.textContent?.trim()).toBe(
      `Camille · ${FR.chrome.workspaceCurrentPersonal}`,
    );
  });

  it('ouvre le panneau', () => {
    const fixture = boot();
    expect(expanded(fixture)).toBe('false');

    openPanel(fixture);

    expect(expanded(fixture)).toBe('true');
  });

  it('un visiteur non reconnu ne voit pas le bloc', () => {
    const fixture = boot(false);
    expect(host(fixture).querySelector('button.who')).toBeNull();
    expect(host(fixture).querySelector('fold-popover')).toBeNull();
  });
});

describe('AccountMenu — la bande de tête', () => {
  it('nomme la PERSONNE et son adresse, initiales comprises', () => {
    const panel = openPanel(boot());

    expect(panel.querySelector('.head-avatar')?.textContent?.trim()).toBe('CR');
    expect(panel.querySelector('.head-title')?.textContent?.trim()).toBe('Camille Roux');
    expect(panel.querySelector('.head-note')?.textContent?.trim()).toBe(
      'camille@chaletmarmotte.fr',
    );
  });
});

/** Plan espace de travail, D8 (Hugo, 2026-09-15). */
describe('AccountMenu — les espaces', () => {
  it('sans société, la section n’existe pas', () => {
    expect(openPanel(boot()).querySelector('.spaces')).toBeNull();
  });

  it('une carte par espace : le perso en tête, puis les sociétés', () => {
    const panel = openPanel(boot(true, PROFILE, [MAISON_A, MAISON_B]));

    expect(texts(panel, '.space-name')).toEqual([
      FR.chrome.workspacePersonal,
      'Chalet Marmotte',
      'SAS B',
    ]);
    expect(texts(panel, '.space-kind')).toEqual([
      FR.chrome.workspaceKindPersonal,
      FR.chrome.workspaceKindPro,
      FR.chrome.workspaceKindPro,
    ]);
    expect(texts(panel, '.space-note')).toEqual([
      FR.chrome.workspacePersonalNote,
      'SAS Marmotte',
      'SAS B',
    ]);
  });

  /** S6, R5 : un site atteint se range après les sociétés, « via » son principal. */
  it('un site atteint se range sous son établissement, qu’on ouvre pour le choisir', () => {
    const fixture = boot(true, PROFILE, [MAISON_A]);
    wire.workspace.sites.set([
      {
        company: { ...MAISON_B, id: 'cmp_site', enseigne: 'Site Daille' },
        via: { companyId: MAISON_A.id, name: 'Chalet Marmotte' },
        canReadBilling: true,
      },
    ]);
    const panel = openPanel(fixture);

    // Premier niveau : l'établissement en une carte, qui compte ses sites.
    expect(texts(panel, '.space-name')).toEqual([FR.chrome.workspacePersonal, 'Chalet Marmotte']);
    expect(texts(panel, '.space-note')[1]).toBe('1 site');

    panel.querySelectorAll<HTMLButtonElement>('.space')[1]?.click();
    fixture.detectChanges();

    // Second niveau : l'espace propre de l'établissement, puis le site.
    expect(texts(panel, '.space-name')).toEqual(['Chalet Marmotte', 'Site Daille']);
    expect(texts(panel, '.space-kind')[1]).toBe(FR.chrome.workspaceKindSite);
    expect(texts(panel, '.space-note')[1]).toBe('via Chalet Marmotte');
    expect(wire.workspace.chosen).toEqual([]);

    panel.querySelectorAll<HTMLButtonElement>('.space')[1]?.click();
    fixture.detectChanges();
    expect(wire.workspace.chosen).toEqual(['cmp_site']);
  });

  it('au-delà de six espaces, un filtre cherche aussi dans les sites', () => {
    const fixture = boot(true, PROFILE, [MAISON_A]);
    wire.workspace.sites.set(
      ['Daille', 'Solaise', 'Méribel', 'Courchevel', 'Tignes', 'Arcs'].map((name, index) => ({
        company: { ...MAISON_B, id: `cmp_site_${String(index)}`, enseigne: name },
        via: { companyId: MAISON_A.id, name: 'Chalet Marmotte' },
        canReadBilling: true,
      })),
    );
    const panel = openPanel(fixture);
    const search = panel.querySelector<HTMLInputElement>('fold-search input');
    expect(search).not.toBeNull();

    search!.value = 'meri';
    search!.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    // L'espace en cours reste montré : c'est le repère de la liste.
    expect(texts(panel, '.space-name')).toEqual([FR.chrome.workspacePersonal, 'Méribel']);
  });

  it('marque l’espace courant, et lui seul', () => {
    const panel = openPanel(boot(true, PROFILE, [MAISON_A, MAISON_B], 'cmp_a'));

    expect(
      Array.from(panel.querySelectorAll('.space')).map((el) => el.getAttribute('aria-pressed')),
    ).toEqual(['false', 'true', 'false']);
  });

  it('choisir une société bascule l’espace, et referme le panneau', () => {
    const fixture = boot(true, PROFILE, [MAISON_A, MAISON_B]);
    const panel = openPanel(fixture);

    panel.querySelectorAll<HTMLButtonElement>('.space')[2]?.click();
    fixture.detectChanges();

    expect(wire.workspace.chosen).toEqual(['cmp_b']);
    expect(expanded(fixture)).toBe('false');
  });
});

describe('AccountMenu — les destinations', () => {
  it('les rend dans l’ordre de `ClientNav`, sans en réordonner aucune', () => {
    const panel = openPanel(boot());

    expect(texts(panel, '.row-label')).toEqual(['Boutique', 'Commandes', 'Paniers récurrents']);
  });

  it('un compteur devient une note ET un badge', () => {
    const panel = openPanel(boot());
    const rows = Array.from(panel.querySelectorAll<HTMLElement>('.row'));

    expect(rows[1]?.querySelector('.row-note')?.textContent?.trim()).toBe('3');
    expect(rows[1]?.querySelector('.row-badge')?.textContent?.trim()).toBe('3');
  });

  /** L'écran n'existe pas encore : la place reste, le clic non. */
  it('une destination sans écran est désactivée et porte le mot d’attente', () => {
    const panel = openPanel(boot());
    const soon = panel.querySelectorAll<HTMLElement>('.row')[2];

    expect(soon?.tagName).toBe('BUTTON');
    expect((soon as HTMLButtonElement | undefined)?.disabled).toBe(true);
    expect(soon?.querySelector('.row-badge')?.textContent?.trim()).toBe(FR.nav.soon);
  });
});

describe('AccountMenu — le pied', () => {
  /**
   * 🔴 « Mon profil » MÈNE À UNE PAGE, et n'ouvre plus de dialogue : deux façons
   * d'éditer la même chose, ce sont deux vérités à tenir d'accord (plan
   * `le-profil-et-l-ouverture-de-compte-pro.md`, « La page `/mon-profil` »). Plus rien à attendre de `/me` non plus — la
   * page porte son propre chargement, donc l'entrée n'est jamais désactivée.
   */
  it('« Mon profil » est un lien vers `/mon-profil`, qui referme le menu', async () => {
    const fixture = boot();
    const panel = openPanel(fixture);
    const profile = panel.querySelector<HTMLAnchorElement>('a.foot-action');

    expect(profile?.textContent?.trim()).toBe(FR.chrome.myProfile);
    expect(profile?.getAttribute('href')).toBe('/mon-profil');

    profile?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    // Le panneau est toujours dans le DOM : son état se lit sur `aria-expanded`.
    expect(expanded(fixture)).toBe('false');
  });

  it('« Se déconnecter » appelle la même sortie que le menu de poche', () => {
    const fixture = boot();
    const panel = openPanel(fixture);

    panel.querySelectorAll<HTMLButtonElement>('.foot-action')[1]?.click();

    expect(wire.logouts).toBe(1);
  });
});
