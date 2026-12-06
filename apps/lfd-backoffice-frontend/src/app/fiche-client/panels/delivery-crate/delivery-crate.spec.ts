import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { CrateDelivery, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { AdminDeliveryCrateService } from '../../../comptes-clients/admin-delivery-crate.service';
import { DeliveryCrate } from './delivery-crate';

interface Wire {
  crate: CrateDelivery | null;
  readonly writes: (CrateDelivery | null)[];
  refuse: HttpErrorResponse | null;
}

async function boot(
  granted: readonly StaffPermission[],
  crate: CrateDelivery | null = null,
): Promise<{ fixture: ComponentFixture<DeliveryCrate>; wire: Wire }> {
  const wire: Wire = { crate, writes: [], refuse: null };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
      {
        provide: AdminDeliveryCrateService,
        useValue: {
          read: () => Promise.resolve({ crate: wire.crate }),
          set: (_companyId: string, _addressId: string, value: CrateDelivery | null) => {
            wire.writes.push(value);
            const refuse = wire.refuse;
            return refuse === null ? Promise.resolve() : Promise.reject(refuse);
          },
        } satisfies Partial<Record<keyof AdminDeliveryCrateService, unknown>>,
      },
    ],
  });
  const fixture = TestBed.createComponent(DeliveryCrate);
  fixture.componentRef.setInput('companyId', 'cmp_1');
  fixture.componentRef.setInput('addressId', 'adr_1');
  await settle(fixture);
  return { fixture, wire };
}

async function settle(fixture: ComponentFixture<DeliveryCrate>): Promise<void> {
  fixture.detectChanges();
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
  fixture.detectChanges();
}

const find = (fixture: ComponentFixture<DeliveryCrate>, selector: string) =>
  fixture.debugElement.query(By.css(selector));

const WRITE: readonly StaffPermission[] = ['delivery_procedures:write'];

const SLOT_NEXT_DAY: CrateDelivery = {
  mode: 'slot',
  pickupTime: '09:00',
  pickupEnd: '11:00',
  pickupDay: 'next_day',
};

function setTime(fixture: ComponentFixture<DeliveryCrate>, selector: string, value: string): void {
  find(fixture, selector).componentInstance.value.set(value);
}

describe('DeliveryCrate — la récupération de contenant d’une adresse', () => {
  it('décochée, ne montre ni le moment ni le jour', async () => {
    const { fixture } = await boot(WRITE);

    expect(find(fixture, '[data-crate-enabled]')).not.toBeNull();
    expect(find(fixture, '[data-crate-time]')).toBeNull();
  });

  it('cochée, propose un créneau le jour même, et enregistre son début et sa fin', async () => {
    const { fixture, wire } = await boot(WRITE);

    find(fixture, '[data-crate-enabled]').triggerEventHandler('checkedChange', true);
    await settle(fixture);
    expect(find(fixture, '[data-crate-mode]').componentInstance.value()).toBe('slot');
    expect(find(fixture, '[data-crate-day]').componentInstance.value()).toBe('same_day');
    const save = find(fixture, '[data-crate-save]').nativeElement as HTMLButtonElement;
    expect(save.disabled).toBe(true);

    setTime(fixture, '[data-crate-time]', '14:00');
    setTime(fixture, '[data-crate-end]', '16:00');
    await settle(fixture);
    save.click();
    await settle(fixture);

    expect(wire.writes).toEqual([
      { mode: 'slot', pickupTime: '14:00', pickupEnd: '16:00', pickupDay: 'same_day' },
    ]);
  });

  it('un créneau qui finit avant son début le dit, et ne s’enregistre pas', async () => {
    const { fixture } = await boot(WRITE);
    find(fixture, '[data-crate-enabled]').triggerEventHandler('checkedChange', true);
    await settle(fixture);
    setTime(fixture, '[data-crate-time]', '16:00');
    await settle(fixture);
    setTime(fixture, '[data-crate-end]', '14:00');
    await settle(fixture);

    expect(find(fixture, '[data-crate-slot-problem]')).not.toBeNull();
    expect((find(fixture, '[data-crate-save]').nativeElement as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('avant une heure : un seul champ, et pas de fin envoyée', async () => {
    const { fixture, wire } = await boot(WRITE, SLOT_NEXT_DAY);

    find(fixture, '[data-crate-mode]').triggerEventHandler('selectionChange', 'deadline');
    await settle(fixture);
    expect(find(fixture, '[data-crate-end]')).toBeNull();
    setTime(fixture, '[data-crate-time]', '18:00');
    await settle(fixture);
    (find(fixture, '[data-crate-save]').nativeElement as HTMLButtonElement).click();
    await settle(fixture);

    expect(wire.writes).toEqual([
      { mode: 'deadline', pickupTime: '18:00', pickupEnd: null, pickupDay: 'next_day' },
    ]);
  });

  it('décocher une consigne enregistrée la retire aussitôt', async () => {
    const { fixture, wire } = await boot(WRITE, SLOT_NEXT_DAY);
    expect(find(fixture, '[data-crate-day]').componentInstance.value()).toBe('next_day');

    find(fixture, '[data-crate-enabled]').triggerEventHandler('checkedChange', false);
    await settle(fixture);

    expect(wire.writes).toEqual([null]);
  });

  it('un refus s’affiche et le formulaire revient à ce qui est enregistré', async () => {
    const { fixture, wire } = await boot(WRITE, SLOT_NEXT_DAY);
    wire.refuse = new HttpErrorResponse({ status: 500 });

    find(fixture, '[data-crate-enabled]').triggerEventHandler('checkedChange', false);
    await settle(fixture);

    expect(find(fixture, '[data-crate-refusal]')).not.toBeNull();
    expect(find(fixture, '[data-crate-end]')).not.toBeNull();
  });

  it('sans le droit, le bouton n’existe pas', async () => {
    const { fixture } = await boot([], SLOT_NEXT_DAY);

    expect(find(fixture, '[data-crate-save]')).toBeNull();
  });
});
