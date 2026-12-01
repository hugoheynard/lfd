import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { ExternalOrderNumberScopeView, StaffPermission } from '@lfd/contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { AdminCompaniesService } from '../../comptes-clients/admin-companies.service';
import {
  OrderExternalOrderNumberCard,
  type ExternalOrderNumberOrder,
} from './order-external-order-number-card';

const ORDER: ExternalOrderNumberOrder = {
  id: 'ord_1',
  orderNumber: 'ORD-1042',
  companyId: 'cmp_chalet',
};

function scope(effective: boolean): ExternalOrderNumberScopeView {
  return {
    companyId: 'cmp_chalet',
    own: null,
    effective,
    sitesInherit: false,
    parentCompanyId: 'cmp_hip',
    recordedBy: null,
    recordedAt: null,
    sites: [],
  };
}

class FakePermissions {
  constructor(private readonly granted: readonly StaffPermission[]) {}
  can(permission: StaffPermission): boolean {
    return this.granted.includes(permission);
  }
}

const ALL: readonly StaffPermission[] = ['b2b_companies:read', 'b2b_place_order:write'];

async function render(
  order: ExternalOrderNumberOrder,
  read: () => Promise<ExternalOrderNumberScopeView>,
  granted: readonly StaffPermission[] = ALL,
): Promise<{ fixture: ComponentFixture<OrderExternalOrderNumberCard>; asked: string[] }> {
  const asked: string[] = [];
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: AdminCompaniesService,
        useValue: {
          externalOrderNumberScope: (companyId: string) => {
            asked.push(companyId);
            return read();
          },
        } satisfies Pick<AdminCompaniesService, 'externalOrderNumberScope'>,
      },
      { provide: FoldPanelHostService, useValue: {} },
      { provide: PermissionsStore, useValue: new FakePermissions(granted) },
    ],
  });
  const fixture = TestBed.createComponent(OrderExternalOrderNumberCard);
  fixture.componentRef.setInput('order', order);
  for (let pass = 0; pass < 3; pass += 1) {
    fixture.detectChanges();
    await fixture.whenStable();
  }
  return { fixture, asked };
}

const host = (fixture: ComponentFixture<OrderExternalOrderNumberCard>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

describe('OrderExternalOrderNumberCard', () => {
  it('une commande qui porte une référence : la référence, et « Corriger »', async () => {
    const { fixture, asked } = await render({ ...ORDER, externalOrderNumber: 'PO-2026-0778' }, () =>
      Promise.resolve(scope(true)),
    );

    expect(asked).toEqual(['cmp_chalet']);
    expect(
      host(fixture).querySelector('[data-external-order-number-value]')?.textContent,
    ).toContain('PO-2026-0778');
    expect(
      host(fixture).querySelector('[data-external-order-number-correct]')?.textContent,
    ).toContain('Corriger');
  });

  it('sans référence, la société en donne : la carte, et « Ajouter »', async () => {
    const { fixture } = await render(ORDER, () => Promise.resolve(scope(true)));

    expect(
      host(fixture).querySelector('[data-external-order-number-correct]')?.textContent,
    ).toContain('Ajouter');
  });

  it('sans référence, la société n’en donne pas : rien', async () => {
    const { fixture } = await render(ORDER, () => Promise.resolve(scope(false)));

    expect(host(fixture).querySelector('[data-order-external-order-number]')).toBeNull();
  });

  it('une commande sans société : aucune lecture du réglage', async () => {
    const { fixture, asked } = await render({ ...ORDER, companyId: null }, () =>
      Promise.resolve(scope(true)),
    );

    expect(asked).toEqual([]);
    expect(host(fixture).querySelector('[data-order-external-order-number]')).toBeNull();
  });

  it('le réglage illisible : dit, et la correction reste proposée', async () => {
    const { fixture } = await render(ORDER, () => Promise.reject(new Error('panne')));

    expect(host(fixture).querySelector('[data-external-order-number-unread]')).not.toBeNull();
    expect(host(fixture).querySelector('[data-external-order-number-correct]')).not.toBeNull();
  });

  it('sans le droit de passer une commande : la référence se lit, sans geste', async () => {
    const { fixture } = await render(
      { ...ORDER, externalOrderNumber: 'PO-1' },
      () => Promise.resolve(scope(true)),
      ['b2b_companies:read'],
    );

    expect(host(fixture).querySelector('[data-external-order-number-value]')).not.toBeNull();
    expect(host(fixture).querySelector('[data-external-order-number-correct]')).toBeNull();
  });
});
