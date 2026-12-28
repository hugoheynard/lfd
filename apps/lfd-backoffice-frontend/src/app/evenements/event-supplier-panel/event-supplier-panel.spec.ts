import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type {
  CreateEventSupplierPayload,
  EventSupplierView,
  ReviseEventSupplierPayload,
} from '@lfd/backoffice-contracts';
import { FoldListboxComponent, FoldPanelRef } from 'fold-ng';
import { beforeEach, describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { CounterCustomersService } from '../../comptoir/counter-customers.service';
import { EventCustomersService, type EventCustomer } from '../event-customers.service';
import { EventSuppliersService } from '../event-suppliers.service';
import { EventSupplierPanel, type EventSupplierPanelData } from './event-supplier-panel';

const LFC: EventSupplierView = {
  id: 'lfc',
  name: 'LFC',
  kind: 'workshop',
  account: { companyId: 'house', companyName: 'Maison', buyerUserId: 'u1', buyerName: 'Ana Roy' },
  archivedAt: null,
};

function customer(id: string, payerIsInHouse: boolean): EventCustomer {
  return {
    id,
    displayName: `Société ${id}`,
    preferredPickupId: null,
    status: 'active',
    settlesOnAccount: false,
    payerIsPublic: false,
    payerIsInHouse,
    addresses: [],
    buyers: [{ userId: 'u1', firstName: 'Ana', lastName: 'Roy', email: 'a@x.fr', role: 'owner' }],
  };
}

let created: { payload: CreateEventSupplierPayload; key: string }[];
let revised: ReviseEventSupplierPayload[];
let closed: unknown[];
let failSave: Error | null;

beforeEach(() => {
  created = [];
  revised = [];
  closed = [];
  failSave = null;
});

async function render(data: EventSupplierPanelData, counter = true) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: FoldPanelRef, useValue: { close: (result?: unknown) => closed.push(result) } },
      {
        provide: PermissionsStore,
        useValue: { can: (permission: string) => counter && permission === 'b2b_counter:read' },
      },
      {
        provide: CounterCustomersService,
        useValue: {
          list: async () =>
            ['house', 'client'].map((id) => ({
              id,
              name: id,
              tradeName: '',
              reference: id,
              siret: '',
            })),
        } satisfies Pick<CounterCustomersService, 'list'>,
      },
      {
        provide: EventCustomersService,
        useValue: {
          read: async (id: string) => customer(id, id === 'house'),
        } satisfies Pick<EventCustomersService, 'read'>,
      },
      {
        provide: EventSuppliersService,
        useValue: {
          create: async (payload: CreateEventSupplierPayload, key: string) => {
            created.push({ payload, key });
            if (failSave !== null) throw failSave;
            return { id: 'new' };
          },
          revise: async (_id: string, payload: ReviseEventSupplierPayload) => {
            revised.push(payload);
          },
        } satisfies Pick<EventSuppliersService, 'create' | 'revise'>,
      },
    ],
  });
  const fixture = TestBed.createComponent(EventSupplierPanel);
  fixture.componentRef.setInput('data', data);
  const root = fixture.nativeElement as HTMLElement;
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  return {
    root,
    settle,
    click: async (selector: string): Promise<void> => {
      const target = root.querySelector<HTMLElement>(selector);
      if (target === null) throw new Error(`absent : ${selector}`);
      target.click();
      await settle();
    },
    choose: async (selector: string, value: string): Promise<void> => {
      const box = fixture.debugElement.query(By.css(selector));
      (box.componentInstance as FoldListboxComponent<string>).selectionChange.emit(value);
      await settle();
    },
    name: async (value: string): Promise<void> => {
      const field = root.querySelector<HTMLInputElement>('[data-supplier-name] input');
      if (field === null) throw new Error('champ absent');
      field.value = value;
      field.dispatchEvent(new Event('input'));
      await settle();
    },
    pick: async (id: string): Promise<void> => {
      root
        .querySelector<HTMLElement>(
          `[data-customer][aria-label="Choisir ${id}"], [data-customer] [aria-label="Choisir ${id}"]`,
        )
        ?.click();
      await settle();
    },
    submit: () => root.querySelector<HTMLButtonElement>('[data-supplier-submit]'),
  };
}

describe('EventSupplierPanel', () => {
  it('crée l’atelier sans compte, et dit qu’il reste à choisir', async () => {
    const view = await render({ supplier: null, hasWorkshop: false });
    expect(view.root.querySelector('[data-account-missing]')?.textContent).toContain(
      'à choisir avant la première commande',
    );
    await view.name('LFC');
    await view.click('[data-supplier-submit]');
    expect(created[0]?.payload).toEqual({ name: 'LFC', kind: 'workshop', account: null });
    expect(closed).toEqual([true]);
  });

  it('refuse un client qui n’est pas une maison, et demande l’acheteur de celle qui l’est', async () => {
    const view = await render({ supplier: null, hasWorkshop: false });
    await view.name('LFC');
    await view.click('[data-account-choose]');
    await view.pick('client');
    expect(view.root.querySelector('[data-account-refusal]')?.textContent).toContain(
      'pas une de nos maisons',
    );
    await view.pick('house');
    expect(view.submit()?.disabled).toBe(true);
    await view.choose('[data-account-buyer]', 'u1');
    await view.click('[data-supplier-submit]');
    expect(created[0]?.payload.account).toEqual({ companyId: 'house', buyerUserId: 'u1' });
  });

  it('un atelier existe déjà : propose une autre entité, sans compte', async () => {
    const view = await render({ supplier: null, hasWorkshop: true });
    await view.name('Cuisine');
    await view.click('[data-supplier-submit]');
    expect(created[0]?.payload).toEqual({ name: 'Cuisine', kind: 'external', account: null });
  });

  it('renomme sans toucher au compte, même sans le droit du comptoir', async () => {
    const view = await render({ supplier: LFC, hasWorkshop: true }, false);
    expect(view.submit()?.disabled).toBe(true);
    expect(view.root.querySelector('[data-supplier-kind], [data-account-change]')).toBeNull();
    await view.name('La Folie Coffee');
    await view.click('[data-supplier-submit]');
    expect(revised).toEqual([
      { name: 'La Folie Coffee', account: { companyId: 'house', buyerUserId: 'u1' } },
    ]);
  });

  it('retire le compte', async () => {
    const view = await render({ supplier: LFC, hasWorkshop: true });
    await view.click('[data-account-clear]');
    await view.click('[data-supplier-submit]');
    expect(revised).toEqual([{ name: 'LFC', account: null }]);
  });

  it('un refus s’affiche, la saisie reste et le même envoi garde sa clé', async () => {
    const view = await render({ supplier: null, hasWorkshop: true });
    await view.name('Cuisine');
    failSave = new Error('nom pris');
    await view.click('[data-supplier-submit]');
    expect(view.root.querySelector('[data-refusal]')).not.toBeNull();
    await view.click('[data-supplier-submit]');
    expect(created[1]?.key).toBe(created[0]?.key);
    expect(closed).toEqual([]);
  });
});
