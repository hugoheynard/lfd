import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { FoldNavLauncherComponent } from 'fold-ng';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { App } from '../app';
import { PermissionsStore } from '../auth/permissions.store';
import { StaffAuth } from '../auth/staff-auth';
import { NavCountsService } from '../nav-counts.service';
import { PushNotificationsService } from '../shared/push/push-notifications.service';

/**
 * **La section « Gestion Boutique » et la Médiathèque de premier niveau**
 * (Hugo, 2026-10-13) — dans les DEUX arbres : le rail et les tuiles du menu
 * mobile ne partagent pas leur modèle, et une entrée posée d'un seul côté y
 * est invisible de l'autre. Chaque entrée garde le droit de sa route.
 */
@Component({ template: '' })
class Blank {}

/**
 * Le lanceur de tuiles n'existe qu'en coquille MOBILE : `mobile` fait croire
 * à un écran tactile (toute requête média répond oui), puis ouvre le lanceur.
 */
function render(granted: readonly StaffPermission[], mobile = false): HTMLElement {
  const original = window.matchMedia;
  if (mobile) {
    window.matchMedia = (media: string): MediaQueryList => {
      const list = new EventTarget();
      return Object.assign(list, {
        matches: true,
        media,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
      });
    };
  }
  try {
    return mount(granted, mobile);
  } finally {
    window.matchMedia = original;
  }
}

function mount(granted: readonly StaffPermission[], mobile: boolean): HTMLElement {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [App],
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      {
        provide: StaffAuth,
        useValue: {
          isLoading: signal(false),
          isAuthenticated: signal(true),
          email: signal('staff@lfc.test'),
          ownsSession: false,
          logout: () => undefined,
        },
      },
      {
        provide: PermissionsStore,
        useValue: {
          can: (permission: StaffPermission) => granted.includes(permission),
          loaded: signal(true),
          loading: signal(false),
          expired: signal(false),
          unavailable: signal(false),
          permissions: signal(granted),
          identity: signal(null),
          ensureLoaded: async () => undefined,
        },
      },
      {
        provide: NavCountsService,
        useValue: {
          companyWarnings: signal(0),
          accessPending: signal(0),
          refresh: async () => undefined,
        },
      },
      { provide: PushNotificationsService, useValue: { reconcile: async () => undefined } },
    ],
  });
  const fixture = TestBed.createComponent(App);
  fixture.detectChanges();
  if (mobile) {
    const launcher = fixture.debugElement.query(By.directive(FoldNavLauncherComponent));
    (launcher.componentInstance as FoldNavLauncherComponent).open.set(true);
    fixture.detectChanges();
  }
  return fixture.nativeElement as HTMLElement;
}

function rail(link: string): string {
  return `a[fold-menu-item][routerLink="${link}"]`;
}
function tile(link: string): string {
  return `a[fold-nav-tile][routerLink="${link}"]`;
}

describe('App — Gestion Boutique', () => {
  it('montre « Opérations » sous lfc_operations:read, dans les deux arbres', () => {
    const link = '/operations';
    const entry = render(['lfc_operations:read']).querySelector(rail(link));
    expect(entry?.getAttribute('label')).toBe('Opérations');
    expect(entry?.closest('fold-menu-section')?.getAttribute('label')).toBe('Gestion Boutique');
    expect(
      render(['lfc_operations:read'], true).querySelector(tile(link))?.getAttribute('label'),
    ).toBe('Opérations');
    expect(render(['pim_catalog:read']).querySelector(rail(link))).toBeNull();
  });

  // L'ancienne grille `/promotions` s'appelle « Règles de prix » depuis la
  // bascule des promotions (L8, 2026-10-30) : le nom « Promotions » est passé
  // au nouvel écran `/promotions-ciblees`.
  it('montre « Règles de prix » sous b2b_settings:read, dans les deux arbres', () => {
    const link = '/promotions';
    expect(render(['b2b_settings:read']).querySelector(rail(link))?.getAttribute('label')).toBe(
      'Règles de prix',
    );
    expect(
      render(['b2b_settings:read'], true).querySelector(tile(link))?.getAttribute('label'),
    ).toBe('Règles de prix');
    expect(render(['pim_catalog:read']).querySelector(rail(link))).toBeNull();
  });

  /**
   * Parti du rail de l'E-commerce le 2026-10-15 (H9) : il doit paraître dans
   * les DEUX arbres de Gestion Boutique, et ne plus paraître dans le rail de
   * l'espace qu'il a quitté.
   */
  it('montre « Catalogue publié » sous b2b_settings:read, dans les deux arbres', () => {
    const link = '/catalogue-publie';
    const entry = render(['b2b_settings:read']).querySelector(rail(link));
    expect(entry?.getAttribute('label')).toBe('Catalogue publié');
    expect(entry?.closest('fold-menu-section')?.getAttribute('label')).toBe('Gestion Boutique');
    expect(
      render(['b2b_settings:read'], true).querySelector(tile(link))?.getAttribute('label'),
    ).toBe('Catalogue publié');
    expect(render(['pim_catalog:read']).querySelector(rail(link))).toBeNull();
  });

  /**
   * Par le `href` rendu, pas par l'attribut : les entrées de l'espace sont
   * liées par `[routerLink]="view.link"`, qui ne laisse aucun attribut à lire.
   * La présence du nouveau lien prouve que le sélecteur voit quelque chose.
   */
  it("ne garde plus l'ancienne entrée de l'E-commerce, ni au rail ni aux tuiles", () => {
    for (const host of [render(['b2b_settings:read']), render(['b2b_settings:read'], true)]) {
      expect(host.querySelector('a[href="/catalogue-publie"]')).not.toBeNull();
      expect(host.querySelector('a[href="/b2b/catalogue"]')).toBeNull();
    }
  });

  /** Partie de la Comptabilité le 2026-10-16 (F2) : son droit seul l'ouvre. */
  it('montre « Fidélité » sous lfc_loyalty:read, dans les deux arbres', () => {
    const link = '/fidelite';
    const entry = render(['lfc_loyalty:read']).querySelector(rail(link));
    expect(entry?.getAttribute('label')).toBe('Fidélité');
    expect(entry?.closest('fold-menu-section')?.getAttribute('label')).toBe('Gestion Boutique');
    expect(
      render(['lfc_loyalty:read'], true).querySelector(tile(link))?.getAttribute('label'),
    ).toBe('Fidélité');
    expect(render(['b2b_accounting:read']).querySelector(rail(link))).toBeNull();
  });

  /** Les suggestions décidées (2026-10-18, RS1) : leur droit seul les ouvre. */
  it('montre « Suggestions » sous lfc_suggestions:read, dans les deux arbres', () => {
    const link = '/suggestions';
    const entry = render(['lfc_suggestions:read']).querySelector(rail(link));
    expect(entry?.getAttribute('label')).toBe('Suggestions');
    expect(entry?.closest('fold-menu-section')?.getAttribute('label')).toBe('Gestion Boutique');
    expect(
      render(['lfc_suggestions:read'], true).querySelector(tile(link))?.getAttribute('label'),
    ).toBe('Suggestions');
    expect(render(['lfc_loyalty:read']).querySelector(rail(link))).toBeNull();
  });

  /** Les cadeaux de commande : leur droit seul les ouvre, dans les deux arbres. */
  it('montre « Cadeaux de commande » sous lfc_order_gifts:read, dans les deux arbres', () => {
    const link = '/cadeaux-de-commande';
    const entry = render(['lfc_order_gifts:read']).querySelector(rail(link));
    expect(entry?.getAttribute('label')).toBe('Cadeaux de commande');
    expect(entry?.closest('fold-menu-section')?.getAttribute('label')).toBe('Gestion Boutique');
    expect(
      render(['lfc_order_gifts:read'], true).querySelector(tile(link))?.getAttribute('label'),
    ).toBe('Cadeaux de commande');
    expect(render(['b2b_pricing:read']).querySelector(rail(link))).toBeNull();
    expect(render(['b2b_pricing:read'], true).querySelector(tile(link))).toBeNull();
  });

  /** Les formules (2026-10-19, F2a) : leur droit seul les ouvre, dans les deux arbres. */
  it('montre « Formules » sous shop_bundles:read, dans les deux arbres', () => {
    const link = '/formules';
    const entry = render(['shop_bundles:read']).querySelector(rail(link));
    expect(entry?.getAttribute('label')).toBe('Formules');
    expect(entry?.closest('fold-menu-section')?.getAttribute('label')).toBe('Gestion Boutique');
    expect(
      render(['shop_bundles:read'], true).querySelector(tile(link))?.getAttribute('label'),
    ).toBe('Formules');
    expect(render(['lfc_suggestions:read']).querySelector(rail(link))).toBeNull();
    expect(render(['lfc_suggestions:read'], true).querySelector(tile(link))).toBeNull();
  });

  /**
   * Parties de la Comptabilité le 2026-10-26 (décision de Hugo) : leur droit
   * seul ouvre la section, et elles en sont la DERNIÈRE entrée, dans les deux
   * arbres.
   */
  it('montre « Limites de prix » sous lfc_price_limits:read seul, en dernier, dans les deux arbres', () => {
    const link = '/limites-de-prix';
    const entry = render(['lfc_price_limits:read']).querySelector(rail(link));
    expect(entry?.getAttribute('label')).toBe('Limites de prix');
    expect(entry?.closest('fold-menu-section')?.getAttribute('label')).toBe('Gestion Boutique');
    expect(
      render(['lfc_price_limits:read'], true).querySelector(tile(link))?.getAttribute('label'),
    ).toBe('Limites de prix');
    expect(render(['b2b_accounting:read']).querySelector(rail(link))).toBeNull();
    expect(render(['b2b_accounting:read'], true).querySelector(tile(link))).toBeNull();
  });

  it('range « Limites de prix » après toutes les autres entrées de Gestion Boutique', () => {
    const all: StaffPermission[] = [
      'b2b_settings:read',
      'lfc_catalog:read',
      'lfc_operations:read',
      'lfc_loyalty:read',
      'lfc_suggestions:read',
      'shop_bundles:read',
      'lfc_price_limits:read',
    ];
    const railLabels = [
      ...render(all).querySelectorAll(
        'fold-menu-section[label="Gestion Boutique"] a[fold-menu-item]',
      ),
    ].map((a) => a.getAttribute('label'));
    expect(railLabels.at(-1)).toBe('Limites de prix');
    expect(railLabels).toHaveLength(8);
    const tileLabels = [
      ...render(all, true).querySelectorAll(
        'fold-nav-section[label="Gestion Boutique"] a[fold-nav-tile]',
      ),
    ].map((a) => a.getAttribute('label'));
    expect(tileLabels.at(-1)).toBe('Limites de prix');
    expect(tileLabels).toHaveLength(8);
  });

  /**
   * Parti en Admin le 2026-10-19 (Hugo) : plus aucune entrée de Gestion
   * Boutique ne mène au webhook, ni au rail ni aux tuiles, et son seul droit
   * ne fait plus paraître la section.
   */
  it('ne montre plus « Webhook vitrine » sous Gestion Boutique, dans aucun des deux arbres', () => {
    for (const host of [render(['lfd_webhooks:read']), render(['lfd_webhooks:read'], true)]) {
      expect(host.querySelector('fold-menu-section[label="Gestion Boutique"]')).toBeNull();
      expect(host.querySelector('fold-nav-group[label="Gestion Boutique"]')).toBeNull();
      expect(host.querySelector('a[href="/webhook-vitrine"]')).toBeNull();
    }
  });

  it('est absente sans aucun de ses droits', () => {
    const host = render(['b2b_orders:read']);
    expect(host.querySelector('fold-menu-section[label="Gestion Boutique"]')).toBeNull();
  });
});

describe('App — la Médiathèque au premier niveau', () => {
  it('paraît hors de toute section, dans les deux arbres, avec media_library:read seul', () => {
    const entry = render(['media_library:read']).querySelector(rail('/mediatheque'));
    expect(entry?.getAttribute('label')).toBe('Médiathèque');
    expect(entry?.closest('fold-menu-section')).toBeNull();
    expect(render(['media_library:read'], true).querySelector(tile('/mediatheque'))).not.toBeNull();
  });

  it('ne fait plus apparaître la section Communication à elle seule', () => {
    expect(
      render(['media_library:read']).querySelector('fold-menu-section[label="Communication"]'),
    ).toBeNull();
  });
});
