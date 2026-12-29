import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { AddressForm } from '@lfd/b2b-ui/address';
import type { EventOrderPayload, EventOrderView } from '@lfd/backoffice-contracts';
import { FoldListboxComponent, FoldPanelRef } from 'fold-ng';
import { beforeEach, describe, expect, it } from 'vitest';

import { PickupAddressesService } from '../../b2b/reglages/pickup-addresses.service';
import { EventCustomersService, type EventCustomer } from '../event-customers.service';
import { EventsService } from '../events.service';
import { EventOrderPanel, type EventOrderPanelData } from './event-order-panel';

const CUSTOMER: EventCustomer = {
  id: 'cmp_1',
  displayName: 'SAS Périn',
  preferredPickupId: null,
  status: 'active',
  settlesOnAccount: true,
  payerIsPublic: false,
  payerIsInHouse: false,
  addresses: [],
  buyers: [],
};
const HALL = {
  label: '',
  ligne1: '1 rue des Lilas',
  ligne2: '',
  codePostal: '75011',
  ville: 'Paris',
  pays: 'France',
};
const DINNER: EventOrderView = {
  id: 'ord_1',
  name: 'Dîner',
  day: '2026-12-13',
  time: '20:00',
  fulfillment: { method: 'delivery', address: HALL },
  lines: [],
  linesRevision: 0,
  purchaseOrders: [],
  supplyOrder: null,
};
const NEW: EventOrderPanelData = {
  eventId: 'evt_1',
  companyId: 'cmp_1',
  days: ['2026-12-12', '2026-12-13'],
  orderId: null,
  source: null,
};

let added: { payload: EventOrderPayload; key: string }[];
let revised: { orderId: string; payload: EventOrderPayload }[];
let closed: unknown[];
let failSave: Error | null;

beforeEach(() => {
  added = [];
  revised = [];
  closed = [];
  failSave = null;
});

async function render(data: EventOrderPanelData, customer: EventCustomer | undefined = CUSTOMER) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: FoldPanelRef, useValue: { close: (result?: unknown) => closed.push(result) } },
      {
        provide: EventCustomersService,
        useValue: { read: async () => customer } satisfies Pick<EventCustomersService, 'read'>,
      },
      {
        provide: PickupAddressesService,
        useValue: {
          listFor: async () => [{ id: 'labo', label: 'Labo', ville: 'Paris' }],
          list: async () => [{ id: 'gare', label: 'Gare', ville: 'Lyon' }],
        },
      },
      {
        provide: EventsService,
        useValue: {
          addOrder: async (_id: string, payload: EventOrderPayload, key: string) => {
            added.push({ payload, key });
            if (failSave !== null) throw failSave;
            return { id: 'ord_new' };
          },
          reviseOrder: async (_id: string, orderId: string, payload: EventOrderPayload) => {
            revised.push({ orderId, payload });
          },
        } satisfies Pick<EventsService, 'addOrder' | 'reviseOrder'>,
      },
    ],
  });
  const fixture = TestBed.createComponent(EventOrderPanel);
  fixture.componentRef.setInput('data', data);
  const root = fixture.nativeElement as HTMLElement;
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  const submit = () => root.querySelector<HTMLButtonElement>('[data-order-submit]');
  return {
    fixture,
    root,
    settle,
    submit,
    save: async (): Promise<void> => {
      submit()?.click();
      await settle();
    },
    name: async (value: string): Promise<void> => {
      const field = root.querySelector<HTMLInputElement>('[data-order-name] input');
      if (field === null) throw new Error('champ absent');
      field.value = value;
      field.dispatchEvent(new Event('input'));
      await settle();
    },
    method: async (label: string): Promise<void> => {
      const radios = [...root.querySelectorAll<HTMLElement>('[data-method] [role="radio"]')];
      radios.find((entry) => entry.textContent.includes(label))?.click();
      await settle();
    },
    choose: async (selector: string, value: string): Promise<void> => {
      const box = fixture.debugElement.query(By.css(selector));
      (box.componentInstance as FoldListboxComponent<string>).selectionChange.emit(value);
      await settle();
    },
  };
}

describe('EventOrderPanel', () => {
  it('ajoute un retrait, le premier jour par défaut et sans heure', async () => {
    const view = await render(NEW);
    expect(view.submit()?.disabled).toBe(true);
    expect(view.root.querySelector('[data-missing]')?.textContent).toContain(
      'le nom, l’acheminement',
    );
    await view.name(' Cocktail ');
    await view.method('Retrait');
    await view.choose('[data-pickup]', 'labo');
    await view.save();
    expect(added.map(({ payload }) => payload)).toEqual([
      {
        name: 'Cocktail',
        day: '2026-12-12',
        time: null,
        fulfillment: { method: 'pickup', pickupAddressId: 'labo' },
      },
    ]);
    expect(closed).toEqual([true]);
  });

  it('livre à une adresse saisie quand le carnet est vide', async () => {
    const view = await render(NEW);
    await view.name('Cocktail');
    await view.method('Livraison');
    expect(view.submit()?.disabled).toBe(true);
    const form = view.fixture.debugElement.query(By.directive(AddressForm))
      .componentInstance as AddressForm;
    form.value.set({
      ...form.value(),
      line1: '1 rue des Lilas',
      postalCode: '75011',
      city: 'Paris',
    });
    await view.settle();
    await view.save();
    expect(added[0]?.payload.fulfillment).toEqual({ method: 'delivery', address: HALL });
  });

  it('modifie la commande préremplie, sans en créer une', async () => {
    const view = await render({ ...NEW, orderId: 'ord_1', source: DINNER });
    await view.choose('[data-order-day]', '2026-12-12');
    await view.save();
    const {
      id: _id,
      lines: _lines,
      linesRevision: _revision,
      purchaseOrders: _bons,
      supplyOrder: _supply,
      ...dinner
    } = DINNER;
    expect(revised).toEqual([{ orderId: 'ord_1', payload: { ...dinner, day: '2026-12-12' } }]);
    expect(added).toEqual([]);
  });

  it('adresse effacée : modifier et dupliquer en demandent une neuve', async () => {
    const source: EventOrderView = {
      ...DINNER,
      fulfillment: { method: 'delivery', address: null },
    };
    const booked: EventCustomer = {
      ...CUSTOMER,
      addresses: [
        {
          ...HALL,
          id: 'adr_1',
          isDefault: true,
          specs: {
            // Réglage du site, préremplissage d'une commande — pas une contrainte.
            signatureRequired: false,
            note: '',
            slotList: { mode: 'everyday', slots: [] },
            deliveryContact: null,
            gps: null,
          },
          procedureStepCount: 0,
          depositAllowed: false,
        },
      ],
    };
    const revise = await render({ ...NEW, orderId: 'ord_1', source }, booked);
    expect(revise.root.querySelector('[data-address-erased]')).not.toBeNull();
    expect(revise.root.querySelector('[data-missing]')?.textContent).toContain(
      'l’adresse de livraison complète',
    );
    expect(revise.submit()?.disabled).toBe(true);
    await revise.choose('[data-address]', 'adr_1');
    await revise.save();
    expect(revised[0]?.payload.fulfillment).toEqual({ method: 'delivery', address: HALL });
    const copy = await render({ ...NEW, companyId: null, source });
    expect(copy.submit()?.disabled).toBe(true);
    expect(copy.root.querySelector('[data-typed-address]')).not.toBeNull();
  });

  it('dupliquée, elle s’ajoute comme une nouvelle', async () => {
    const view = await render({ ...NEW, source: DINNER });
    await view.save();
    expect(added[0]?.payload.name).toBe('Dîner');
    expect(revised).toEqual([]);
  });

  it('un refus s’affiche, la saisie reste, et le même envoi garde sa clé', async () => {
    const view = await render({ ...NEW, source: DINNER });
    failSave = new Error('refusé');
    await view.save();
    expect(view.root.querySelector('[data-refusal]')).not.toBeNull();
    expect(closed).toEqual([]);
    failSave = null;
    await view.save();
    expect(added[1]?.key).toBe(added[0]?.key);
    expect(closed).toEqual([true]);
  });

  it('sans compte, propose tous les points et n’a pas de carnet', async () => {
    const view = await render({ ...NEW, companyId: null });
    await view.name('Buffet');
    await view.method('Retrait');
    await view.choose('[data-pickup]', 'gare');
    await view.save();
    expect(added[0]?.payload.fulfillment).toEqual({ method: 'pickup', pickupAddressId: 'gare' });
  });

  it('un point fermé depuis redevient à choisir', async () => {
    const source: EventOrderView = {
      ...DINNER,
      fulfillment: { method: 'pickup', pickupAddressId: 'ferme', pickupName: 'Fermé' },
    };
    const view = await render({ ...NEW, orderId: 'ord_1', source });
    expect(view.root.querySelector('[data-missing]')?.textContent).toContain('le point de retrait');
  });

  it('en cours à l’atelier, le jour se fige et l’écran dit quoi reporter', async () => {
    const supplyOrder = {
      orderId: 'o1',
      orderNumber: 'ORD-0042',
      state: 'open',
      day: '2026-12-13',
      purchaseOrderId: 'bon_1',
      purchaseOrderVersion: 1,
    } as const;
    const source = { ...DINNER, supplyOrder };
    const day = (view: Awaited<ReturnType<typeof render>>) =>
      (
        view.fixture.debugElement.query(By.css('[data-order-day]'))
          .componentInstance as FoldListboxComponent<string>
      ).disabled();
    const revised = await render({ ...NEW, orderId: 'ord_1', source });
    expect(revised.root.querySelector('[data-supply-running]')?.textContent).toContain('ORD-0042');
    expect(day(revised)).toBe(true);
    const duplicated = await render({ ...NEW, source });
    expect(duplicated.root.querySelector('[data-supply-running]')).toBeNull();
    expect(day(duplicated)).toBe(false);
  });
});
