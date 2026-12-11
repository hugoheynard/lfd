import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { App } from '../app';
import { PermissionsStore } from '../auth/permissions.store';
import { StaffAuth } from '../auth/staff-auth';
import { NavCountsService } from '../nav-counts.service';
import { PushNotificationsService } from '../shared/push/push-notifications.service';
import { WorkspaceRailStore } from '../shared/workspace-rail/workspace-rail.store';

/**
 * **L'espace Comptabilité** (adresses `/finance`) : depuis que l'Admin a son
 * espace, ses vues sont au menu principal, sans rail secondaire (décidé par
 * Hugo le 2026-12-11).
 */
@Component({ template: '' })
class Blank {}

async function mountAt(url: string, granted: readonly StaffPermission[]): Promise<HTMLElement> {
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
  await TestBed.inject(Router).navigateByUrl(url);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('App — l’espace Comptabilité', () => {
  it('range ses vues au menu principal, chacune selon son droit', async () => {
    const host = await mountAt('/finance/chorus-pro', ['company_finance:read']);
    // `[label]` est lié en propriété : on lit le texte rendu, pas l'attribut.
    const labels = [...host.querySelectorAll('a[fold-menu-item]')].map(
      (item) => item.textContent?.trim() ?? '',
    );

    expect(labels).toEqual(
      expect.arrayContaining([
        'Tableau de bord',
        'Entités juridiques',
        'Codes comptables',
        'Chorus Pro',
        'Liens de paiement',
      ]),
    );
    expect(labels).not.toContain('Récap des factures');
    expect(labels).not.toContain('Admin');
  });

  it('ne publie plus de rail secondaire', async () => {
    await mountAt('/finance/chorus-pro', ['company_finance:read']);
    expect(TestBed.inject(WorkspaceRailStore).rail()).toBeNull();
  });
});
