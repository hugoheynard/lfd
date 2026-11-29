import { TestBed } from '@angular/core/testing';
import type { StaffPermission } from '@lfd/contracts';
import { signal } from '@angular/core';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { CustomerRequestsInbox } from '../../../b2b/demandes/customer-requests-inbox.store';
import { ResupplySwitchStore } from '../../resupply-switch/resupply-switch.store';
import { WORKSPACES, WorkspaceCatalogue } from '../workspaces';

/**
 * **« L'un de ces droits »** (`needsAny`) : « Qui commande » se lit avec le
 * droit de lecture de l'un des blocs qu'elle montre
 * (`plan-qui-commande-et-comment.md`, § 3.1), comme sa route
 * `anyPermissionGuard`. `needs`, lui, exige toujours TOUS ses droits.
 */
function commandesViews(granted: readonly StaffPermission[]): readonly string[] {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: PermissionsStore,
        useValue: {
          ensureLoaded: () => Promise.resolve(),
          can: (permission: StaffPermission) => granted.includes(permission),
        } satisfies Pick<PermissionsStore, 'ensureLoaded' | 'can'>,
      },
      { provide: CustomerRequestsInbox, useValue: { pendingCount: () => null } },
      {
        provide: ResupplySwitchStore,
        useValue: {
          ensureLoaded: () => Promise.resolve(),
          enabled: signal(false),
        } satisfies Pick<ResupplySwitchStore, 'ensureLoaded' | 'enabled'>,
      },
    ],
  });
  return TestBed.inject(WorkspaceCatalogue)
    .views('exploitation')()
    .filter((view) => view.section === 'Commandes')
    .map((view) => view.key);
}

describe('le rail — une vue ouverte par l’un de ses droits', () => {
  it.each<StaffPermission>([
    'lfc_order_opening:read',
    'lfc_order_settings:read',
    'delivery_availability:read',
    'lfc_site_settings:read',
  ])('montre « Qui commande », en tête des Commandes, à qui ne tient que %s', (permission) => {
    expect(commandesViews([permission])[0]).toBe('commandes-qui-commande');
  });

  it('la cache à qui ne tient aucun de ses droits', () => {
    expect(commandesViews(['b2b_settings:read'])).not.toContain('commandes-qui-commande');
  });

  it('ne publie pas ses droits dans l’entrée', () => {
    expect(commandesViews(['lfc_site_settings:read'])).toEqual(['commandes-qui-commande']);
    TestBed.inject(WorkspaceCatalogue)
      .views('exploitation')()
      .forEach((view) => expect(Object.keys(view)).not.toContain('needsAny'));
  });

  it('« Jour même » a quitté le rail : son réglage vit dans « Qui commande »', () => {
    const links = WORKSPACES.exploitation.views.map((view) => view.link);
    expect(links).not.toContain('/reglages/commandes/jour-meme');
    expect(links).toContain('/reglages/commandes/qui-commande');
  });
});
