import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { CounterParticularsService } from '../../comptoir/counter-particulars.service';
import {
  OrderThirdPartySettlementCard,
  type ThirdPartySettlementOrder,
} from './order-third-party-settlement-card';

class FakePermissions {
  constructor(private readonly granted: readonly StaffPermission[]) {}
  can(permission: StaffPermission): boolean {
    return this.granted.includes(permission);
  }
}

class FakeParticulars {
  readonly sent: { orderId: string; reference: string; key: string }[] = [];
  refusal: unknown = null;
  recordThirdPartyReference(orderId: string, reference: string, key: string): Promise<void> {
    this.sent.push({ orderId, reference, key });
    return this.refusal === null ? Promise.resolve() : Promise.reject(this.refusal);
  }
}

const APP = (orderReference: string | null): ThirdPartySettlementOrder => ({
  id: 'ord_1',
  settledOutside: { venue: 'third_party_app', appName: 'Uber Eats', orderReference },
});

async function render(
  order: ThirdPartySettlementOrder,
  options: { granted?: readonly StaffPermission[]; api?: FakeParticulars } = {},
): Promise<{ fixture: ComponentFixture<OrderThirdPartySettlementCard>; api: FakeParticulars }> {
  const api = options.api ?? new FakeParticulars();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: CounterParticularsService, useValue: api },
      {
        provide: PermissionsStore,
        useValue: new FakePermissions(options.granted ?? ['b2b_place_order:write']),
      },
    ],
  });
  const fixture = TestBed.createComponent(OrderThirdPartySettlementCard);
  fixture.componentRef.setInput('order', order);
  fixture.detectChanges();
  await fixture.whenStable();
  return { fixture, api };
}

const host = (fixture: ComponentFixture<OrderThirdPartySettlementCard>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

async function type(
  fixture: ComponentFixture<OrderThirdPartySettlementCard>,
  value: string,
): Promise<void> {
  const input = host(fixture).querySelector<HTMLInputElement>(
    '[data-third-party-reference-input] input',
  );
  if (input === null) throw new Error('champ absent');
  input.value = value;
  input.dispatchEvent(new Event('input'));
  fixture.detectChanges();
  await fixture.whenStable();
}

async function submit(fixture: ComponentFixture<OrderThirdPartySettlementCard>): Promise<void> {
  host(fixture)
    .querySelector('form')
    ?.dispatchEvent(new Event('submit', { cancelable: true }));
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('OrderThirdPartySettlementCard', () => {
  it('aucune carte pour une commande qui n’est pas réglée par une application', async () => {
    for (const settledOutside of [
      null,
      { venue: 'shop_till' as const },
      { venue: 'shop_till_prepaid' as const },
    ]) {
      const { fixture } = await render({ id: 'ord_1', settledOutside });
      expect(host(fixture).querySelector('[data-third-party-settlement]')).toBeNull();
    }
  });

  it('une référence notée : le nom, la référence, aucun geste', async () => {
    const { fixture } = await render(APP('UE-77'));

    expect(host(fixture).querySelector('[data-third-party-app]')?.textContent).toContain(
      'Uber Eats',
    );
    expect(host(fixture).querySelector('[data-third-party-reference]')?.textContent).toContain(
      'UE-77',
    );
    expect(host(fixture).textContent).toContain('L’application tierce prévient le client');
    expect(host(fixture).querySelector('form')).toBeNull();
  });

  it('sans référence : le dit, et la note une fois avant de relire la fiche', async () => {
    const { fixture, api } = await render(APP(null));
    let recorded = 0;
    fixture.componentInstance.recorded.subscribe(() => (recorded += 1));

    expect(host(fixture).textContent).toContain('Référence de l’application non notée');
    await type(fixture, '  UE-77 ');
    await submit(fixture);

    expect(api.sent).toHaveLength(1);
    expect(api.sent[0]).toMatchObject({ orderId: 'ord_1', reference: 'UE-77' });
    expect(recorded).toBe(1);
  });

  it('un refus du serveur s’affiche avec sa phrase, et la fiche n’est pas relue', async () => {
    const api = new FakeParticulars();
    api.refusal = new HttpErrorResponse({
      status: 409,
      error: { message: 'La référence est déjà notée.' },
    });
    const { fixture } = await render(APP(null), { api });
    let recorded = 0;
    fixture.componentInstance.recorded.subscribe(() => (recorded += 1));

    await type(fixture, 'UE-77');
    await submit(fixture);

    expect(
      host(fixture).querySelector('[data-third-party-reference-error]')?.textContent,
    ).toContain('La référence est déjà notée.');
    expect(recorded).toBe(0);
  });

  it('sans le droit de la saisie : l’absence se lit, sans geste', async () => {
    const { fixture } = await render(APP(null), { granted: ['b2b_companies:read'] });

    expect(host(fixture).textContent).toContain('Référence de l’application non notée');
    expect(host(fixture).querySelector('form')).toBeNull();
  });
});
