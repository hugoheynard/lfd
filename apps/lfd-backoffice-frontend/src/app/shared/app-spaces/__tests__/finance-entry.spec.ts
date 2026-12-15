import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Route } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import type { AnyPermissionGuard, PermissionGuard } from '../../../auth/permission.guard';
import { PermissionsStore } from '../../../auth/permissions.store';
import { CustomerRequestsInbox } from '../../../b2b/demandes/customer-requests-inbox.store';
import { financeRoutes } from '../../../finance/finance.routes';
import { ResupplySwitchStore } from '../../resupply-switch/resupply-switch.store';
import { WorkspaceCatalogue } from '../../workspace-rail/workspaces';
import { financeSpaceEntry } from '../finance-entry';

/** Les vues Finance qu'une personne voit, et où l'espace la mène. */
function finance(granted: readonly StaffPermission[]): {
  readonly views: readonly string[];
  readonly entry: string | null;
} {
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
  const views = TestBed.inject(WorkspaceCatalogue).views('finance')();
  return {
    views: views.map((view) => view.key),
    entry: financeSpaceEntry((permission) => granted.includes(permission), views),
  };
}

function isSingle(guard: unknown): guard is PermissionGuard {
  return typeof guard === 'function' && 'permission' in guard;
}

function isAnyOf(guard: unknown): guard is AnyPermissionGuard {
  return typeof guard === 'function' && 'anyOf' in guard;
}

/** Les droits qu'exigent les gardes d'une route : chacun est une liste « l'un ou l'autre ». */
function guardsOf(route: Route | undefined): readonly (readonly StaffPermission[])[] {
  return (route?.canActivate ?? []).flatMap((guard: unknown) => {
    if (isSingle(guard)) {
      return [[guard.permission]];
    }
    return isAnyOf(guard) ? [guard.anyOf] : [];
  });
}

const FINANCE_ONLY = [
  'tableau-de-bord',
  'entites-juridiques',
  'activites',
  'codes-comptables',
  'chorus-pro',
  'liens-de-paiement',
];

describe("l'espace Finance — ouvert par le droit d'au moins une vue", () => {
  it('company_finance seul : les vues Finance seules, et le tableau de bord pour atterrir', () => {
    expect(finance(['company_finance:read'])).toEqual({
      views: FINANCE_ONLY,
      entry: '/finance/tableau-de-bord',
    });
  });

  it('b2b_accounting seul : le récap et les virements en retard, plus aucune vue Finance seule', () => {
    expect(finance(['b2b_accounting:read'])).toEqual({
      views: ['recap-des-factures', 'virements-en-retard'],
      entry: '/finance/recap-des-factures',
    });
  });

  it('les deux : toutes les vues, le récap des factures compris', () => {
    expect(finance(['company_finance:read', 'b2b_accounting:read']).views).toEqual([
      ...FINANCE_ONLY.slice(0, 2),
      'recap-des-factures',
      'virements-en-retard',
      ...FINANCE_ONLY.slice(2),
    ]);
  });

  it('manual_invoices seul : les factures libres et les devis, sans les articles qui nomment leur activité', () => {
    expect(finance(['manual_invoices:read'])).toEqual({
      views: ['factures-libres', 'devis'],
      entry: '/finance/factures-libres',
    });
  });

  it("aucun : pas d'espace Finance, même avec l'Admin, qui a le sien", () => {
    expect(finance([]).entry).toBeNull();
  });

  it("l'essai seul ne franchit pas la garde de /finance : pas d'atterrissage dessus", () => {
    expect(finance(['pay_link_test:read']).entry).toBeNull();
  });

  const alone: readonly (readonly StaffPermission[])[] = [
    ['company_finance:read'],
    ['b2b_accounting:read'],
    ['manual_invoices:read'],
  ];
  for (const granted of alone) {
    it(`${granted.join(', ')} seul ne voit aucune vue dont la route lui serait fermée`, () => {
      const parent = financeRoutes.find((route) => route.path === 'finance');
      for (const key of finance(granted).views) {
        const child = parent?.children?.find((route) => route.path === key);
        const required = [...guardsOf(parent), ...guardsOf(child)];
        expect(child, key).toBeDefined();
        expect(
          required.every((anyOf) => anyOf.some((permission) => granted.includes(permission))),
          key,
        ).toBe(true);
      }
    });
  }
});
