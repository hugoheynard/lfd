import { Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, type UrlTree } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { permissionGuard } from '../permission.guard';
import { ResupplySwitchStore } from '../../shared/resupply-switch/resupply-switch.store';
import { PermissionsStore } from '../permissions.store';

/**
 * Le garde de route **cache**, il ne refuse pas — le mur est côté serveur. Ce
 * qu'il doit faire correctement, c'est ne jamais laisser quelqu'un sur une page
 * vide : refusé, il **redirige** vers la première porte ouverte.
 *
 * Le piège qu'il faut éprouver est la redirection en rond : quelqu'un sans
 * aucun droit ne doit pas rebondir de garde en garde. C'est le cas qui fige un
 * navigateur, et aucun test ne le couvrait.
 */
function guardWith(permissions: readonly StaffPermission[]): Promise<boolean | UrlTree> {
  const store: Pick<PermissionsStore, 'ensureLoaded' | 'can'> = {
    ensureLoaded: (): Promise<void> => Promise.resolve(),
    can: (permission: StaffPermission): boolean => permissions.includes(permission),
  };
  TestBed.configureTestingModule({
    providers: [{ provide: PermissionsStore, useValue: store }],
  });
  const injector = TestBed.inject(Injector);
  const guard = permissionGuard('b2b_growth:read');
  return runInInjectionContext(injector, () =>
    Promise.resolve(guard(null as never, null as never)),
  ) as Promise<boolean | UrlTree>;
}

/** Le chemin d'un `UrlTree`, ou `null` si le garde a laissé passer. */
function redirectPath(result: boolean | UrlTree): string | null {
  return typeof result === 'boolean' ? null : TestBed.inject(Router).serializeUrl(result);
}

describe('permissionGuard — laisse passer qui a le droit', () => {
  it('accepte la navigation quand la permission est là', async () => {
    const result = await guardWith(['b2b_growth:read']);

    expect(result).toBe(true);
  });
});

describe('permissionGuard — redirige plutôt que de bloquer', () => {
  it("renvoie vers la première destination ouverte, dans l'ordre du menu", async () => {
    // L'ordre compte : `companies` passe avant `orders`, comme dans le menu.
    // Renvoyer ailleurs donnerait l'impression d'avoir cliqué de travers.
    const result = await guardWith(['b2b_companies:read', 'b2b_orders:read']);

    expect(redirectPath(result)).toBe('/commercial/comptes-clients');
  });

  it('renvoie le livreur vers sa tournée, en tête de liste (MT-D7 v2)', async () => {
    const result = await guardWith(['delivery_driving:read', 'delivery_driving:write']);

    expect(redirectPath(result)).toBe('/coursier');
  });

  /**
   * Plan `plan-droits-par-geste.md`, 5.1 : qui ne tient qu'un geste du
   * fournil ou du retrait atterrit sur SA vue, au lieu de passer de 403 en 403.
   */
  it.each([
    ['production_worksheet:read', '/fournil'],
    ['production_plan:read', '/prod-manager'],
    ['production_settings:read', '/reglages/production/fournil'],
    ['production_packing:read', '/colisage'],
    ['handover_counter:read', '/comptoir/retrait'],
    // Réglages › Commandes (plan-reglages-commandes.md §3.3).
    ['lfc_order_settings:read', '/reglages/commandes/heure-limite'],
    ['lfc_order_opening:read', '/reglages/commandes/ouverture'],
    // Réglages › Légal (plan des CGV, C0′).
    ['lfc_legal:read', '/reglages/legal/cgv'],
    // L'éditeur d'e-mails et la médiathèque (2026-11-07).
    ['mail_templates:read', '/emails'],
    ['media_library:read', '/mediatheque'],
    // Le journal des ventes de Folie Events, seul droit de la comptabilité.
    ['folie_event_fiscal:read', '/folie-event/journal'],
  ] as const)('renvoie qui ne tient que %s vers %s', async (permission, path) => {
    const result = await guardWith([permission]);

    expect(redirectPath(result)).toBe(path);
  });

  it('descend dans la liste quand les premières portes sont fermées', async () => {
    const result = await guardWith(['b2b_settings:read']);

    expect(redirectPath(result)).toBe('/catalogue-publie');
  });
});

describe('permissionGuard — le cas qui fige un navigateur', () => {
  it("laisse passer quand AUCUNE porte n'est ouverte", async () => {
    // Sans ça, chaque redirection retomberait sur un garde qui redirige : le
    // navigateur boucle, et la personne ne voit jamais l'écran qui explique
    // qu'elle n'a aucun périmètre.
    const result = await guardWith([]);

    expect(result).toBe(true);
  });
});

/**
 * Les réassorts ne sont une porte que réassort allumé : éteint, qui ne tient
 * que leur droit y serait renvoyé, puis renvoyé au Prod manager, puis au
 * prévisionnel… en rond.
 */
describe('permissionGuard — la porte des réassorts suit l’interrupteur', () => {
  function guardWithSwitch(
    permissions: readonly StaffPermission[],
    enabled: boolean,
  ): Promise<boolean | UrlTree> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: PermissionsStore,
          useValue: {
            ensureLoaded: (): Promise<void> => Promise.resolve(),
            can: (permission: StaffPermission): boolean => permissions.includes(permission),
          } satisfies Pick<PermissionsStore, 'ensureLoaded' | 'can'>,
        },
        {
          provide: ResupplySwitchStore,
          useValue: {
            ensureLoaded: (): Promise<void> => Promise.resolve(),
            enabled: (): boolean => enabled,
          } satisfies Pick<ResupplySwitchStore, 'ensureLoaded'> & { enabled: () => boolean },
        },
      ],
    });
    const guard = permissionGuard('b2b_growth:read');
    return runInInjectionContext(TestBed.inject(Injector), () =>
      Promise.resolve(guard(null as never, null as never)),
    ) as Promise<boolean | UrlTree>;
  }

  it('allumé, renvoie qui ne tient que les réassorts vers eux', async () => {
    expect(redirectPath(await guardWithSwitch(['production_resupply:read'], true))).toBe(
      '/prod-manager/reassorts',
    );
  });

  it('éteint, passe à la porte suivante', async () => {
    const result = await guardWithSwitch(
      ['production_resupply:read', 'production_packing:read'],
      false,
    );
    expect(redirectPath(result)).toBe('/colisage');
  });

  it('éteint et sans autre porte, laisse passer plutôt que de tourner en rond', async () => {
    expect(await guardWithSwitch(['production_resupply:read'], false)).toBe(true);
  });
});
