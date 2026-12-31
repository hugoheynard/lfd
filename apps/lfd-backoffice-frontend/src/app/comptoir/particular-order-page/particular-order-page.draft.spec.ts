import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  NO_PICKUP_DISCOUNTS,
  type CatalogItemView,
  type DeliveryZoneView,
  type PickupAddressView,
} from '@lfd/contracts';
import {
  particularOrderDraftPayloadSchema,
  type CounterParticularCard,
  type CustomerShelfPricesView,
  type ParticularOrderDraftPayload,
  type ParticularOrderDraftSummaryView,
  type ParticularOrderDraftView,
} from '@lfd/backoffice-contracts';
import { NEVER } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { DeliveryZonesService } from '../../b2b/reglages/delivery-zones.service';
import { PickupAddressesService } from '../../b2b/reglages/pickup-addresses.service';
import { AdminCatalogService } from '../../commandes/catalog.service';
import { ThirdPartyAppsService } from '../../reglages/commandes/third-party-apps.service';
import { CounterParticularsService } from '../counter-particulars.service';
import { OfferedParticularOrdersService } from '../offered-particular-orders.service';
import { ParticularOrderDraftsService } from '../particular-order-drafts.service';
import { ParticularOrderPage } from './particular-order-page';

/** Un secteur desservi, à 20 € la livraison. */
const VAL: DeliveryZoneView = {
  id: 'z',
  label: 'Val',
  postalPrefixes: ['73'],
  fee: { mode: 'amount', cents: 2000 },
};

const JEANNE: CounterParticularCard = {
  id: 'u1',
  firstName: 'Jeanne',
  lastName: 'Martin',
  maskedEmail: 'j***@exemple.fr',
  maskedPhone: '',
  connectable: false,
  noShowCount: 0,
};
const PAUL: CounterParticularCard = { ...JEANNE, id: 'u2', firstName: 'Paul' };
const POINT: PickupAddressView = {
  id: 'a',
  label: 'a',
  ligne1: '1 rue',
  ligne2: '',
  codePostal: '73000',
  ville: 'Chambéry',
  pays: 'FR',
  discounts: NO_PICKUP_DISCOUNTS,
  pickupAudiences: { b2b: true, b2c: true },
  opening: { publicOpening: { start: '08:00', end: '10:00' }, proPickup: null },
};
const CROISSANT: CatalogItemView = {
  sku: 'OPEN',
  name: 'Croissant',
  unitPriceMillicents: 100_000,
  vatRate: 5.5,
  family: null,
  category: null,
};
const SHELF: CustomerShelfPricesView = {
  audience: 'public',
  items: [
    {
      sku: 'OPEN',
      unitPriceMillicents: 90_000,
      struckFromMillicents: null,
      unitPriceTtcCents: 95,
      struckFromTtcCents: null,
      lockedReason: null,
    },
  ],
};

function draftFor(
  id: string,
  payload: Partial<ParticularOrderDraftPayload> = {},
): ParticularOrderDraftView {
  return {
    ...particularOrderDraftPayloadSchema.parse({
      note: 'sans sucre',
      lines: [{ sku: 'OPEN', quantity: 4 }],
    }),
    ...payload,
    buyerUserId: id,
    savedAt: '2026-01-02T09:00:00.000Z',
    savedByName: 'Céline B.',
  };
}

const CONTENT = {
  itemCount: 4,
  fulfillmentMethod: 'pickup',
  pickupAddressId: null,
  requestedDeliveryDate: null,
  requestedWindow: null,
  estimatedTotalCents: null,
} as const;

type Find = (id: string) => Promise<ParticularOrderDraftView | null>;

async function open(
  find: Find,
  waiting: readonly ParticularOrderDraftSummaryView[] = [],
  brouillon?: string,
) {
  const save = vi.fn((_id: string, _payload: ParticularOrderDraftPayload) => Promise.resolve());
  const discard = vi.fn((_id: string) => Promise.resolve());
  const place = vi.fn(() => Promise.resolve({ id: 'o1', orderNumber: 'CMD-1', totalCents: 1 }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: CounterParticularsService,
        useValue: {
          place,
          estimate: () => NEVER,
          shelfPrices: () => Promise.resolve(SHELF),
          delivery: () => Promise.resolve({ open: true, windowMode: 'slot' }),
        },
      },
      { provide: OfferedParticularOrdersService, useValue: {} },
      { provide: DeliveryZonesService, useValue: { listFor: () => Promise.resolve([VAL]) } },
      { provide: AdminCatalogService, useValue: { list: () => Promise.resolve([CROISSANT]) } },
      { provide: PickupAddressesService, useValue: { list: () => Promise.resolve([POINT]) } },
      {
        provide: ThirdPartyAppsService,
        useValue: { list: () => Promise.resolve([{ id: 'app1', name: 'Appli' }]) },
      },
      {
        provide: ParticularOrderDraftsService,
        useValue: { list: () => Promise.resolve(waiting), find, save, discard },
      },
      { provide: PermissionsStore, useValue: { can: () => true } },
    ],
  });
  const fixture = TestBed.createComponent(ParticularOrderPage);
  fixture.componentRef.setInput('brouillon', brouillon);
  const settle = async (): Promise<void> => {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  const page = fixture.componentInstance;
  const el = fixture.nativeElement as HTMLElement;
  const click = async (selector: string): Promise<void> => {
    el.querySelector<HTMLElement>(selector)?.click();
    await settle();
  };
  return { page, el, settle, click, save, discard };
}

describe('ParticularOrderPage — le brouillon d’un particulier', () => {
  it('met la saisie de côté sur la personne, même incomplète', async () => {
    const { page, settle, click, save, el } = await open(() => Promise.resolve(null));
    page['choose'](JEANNE);
    page['cart'].add({ sku: 'OPEN', name: 'Croissant', unitPriceMillicents: 90_000 }, 3);
    page['route'].note.set('pour 9 h');
    await settle();
    await click('[data-save-draft]');

    expect(save).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({
        note: 'pour 9 h',
        requestedWindow: null,
        lines: [{ sku: 'OPEN', quantity: 3 }],
      }),
    );
    expect(el.querySelector('[data-draft-resumed]')).not.toBeNull();
  });

  it('reprend le brouillon au choix de la personne, avec ses réglages', async () => {
    const { page, settle, el } = await open((id) =>
      Promise.resolve(
        draftFor(id, {
          pickupAddressId: 'a',
          requestedWindow: { start: '08:00', end: '09:00' },
          settlement: {
            mode: 'third_party_app',
            appChoice: 'app1',
            otherName: '',
            reference: 'R-1',
          },
          itemLimitOverrideReason: 'vu avec le fournil',
        }),
      ),
    );
    page['choose'](JEANNE);
    await settle();

    expect(page['cart'].lines()).toMatchObject([{ sku: 'OPEN', quantity: 4 }]);
    expect(page['route'].note()).toBe('sans sucre');
    expect(page['route'].window()).toEqual({ start: '08:00', end: '09:00' });
    expect(page['route'].itemLimitOverriding()).toBe(true);
    // L'application reprise se confronte à la liste : son nom revient.
    expect(page['settlementDraft'].appChoice()).toBe('app1');
    expect(page['settlementDraft'].listedAppName()).toBe('Appli');
    expect(el.querySelector('[data-draft-resumed]')?.textContent).toContain('par Céline B.');
  });

  it('n’écrase jamais un panier en cours : il propose', async () => {
    const { page, settle, click, el } = await open((id) => Promise.resolve(draftFor(id)));
    page['cart'].add({ sku: 'OPEN', name: 'Croissant', unitPriceMillicents: 90_000 }, 1);
    page['choose'](JEANNE);
    await settle();
    expect(page['cart'].lines()).toMatchObject([{ quantity: 1 }]);
    expect(el.querySelector('[data-draft-waiting]')).not.toBeNull();

    await click('[data-draft-resume]');
    expect(page['cart'].lines()).toMatchObject([{ quantity: 4 }]);
  });

  it('jette la réponse d’une personne qu’on a quittée', async () => {
    let answer: (draft: ParticularOrderDraftView) => void = () => undefined;
    const { page, settle } = await open((id) =>
      id === 'u1'
        ? new Promise((resolve) => {
            answer = resolve;
          })
        : Promise.resolve(null),
    );
    page['choose'](JEANNE);
    page['changePerson']();
    page['choose'](PAUL);
    answer(draftFor('u1'));
    await settle();
    expect(page['cart'].isEmpty()).toBe(true);
    expect(page['draft'].state()).toEqual({ kind: 'none' });
  });

  it('dit qu’un brouillon n’a pas pu être lu', async () => {
    const { page, settle, el } = await open(() => Promise.reject(new Error('panne')));
    page['choose'](JEANNE);
    await settle();
    expect(el.querySelector('[data-draft-unread]')).not.toBeNull();
  });

  it('jette le brouillon et vide la saisie', async () => {
    const { page, settle, click, discard } = await open((id) => Promise.resolve(draftFor(id)));
    page['choose'](JEANNE);
    await settle();
    await click('[data-draft-drop]');
    expect(discard).toHaveBeenCalledWith('u1');
    expect(page['cart'].isEmpty()).toBe(true);
    expect(page['person']()).toEqual(JEANNE);
  });

  it('efface le brouillon réalisé, jamais celui qu’on n’a pas repris', async () => {
    const { page, settle, discard } = await open((id) => Promise.resolve(draftFor(id)));
    page['cart'].add({ sku: 'OPEN', name: 'Croissant', unitPriceMillicents: 90_000 }, 1);
    page['choose'](JEANNE);
    await settle();
    page['draft'].placed('u1');
    expect(discard).not.toHaveBeenCalled();
    page['drafting'].resume();
    page['draft'].placed('u1');
    expect(discard).toHaveBeenCalledWith('u1');
  });

  it('montre les brouillons en attente avant la recherche, et ouvre celui qu’on choisit', async () => {
    const { page, el, settle } = await open(
      (id) => Promise.resolve(draftFor(id)),
      [
        {
          person: JEANNE,
          content: CONTENT,
          savedAt: '2026-01-02T09:00:00.000Z',
          savedByName: 'Céline B.',
        },
      ],
    );
    const card = el.querySelector('[data-waiting-draft]');
    expect(card?.textContent).toContain('Jeanne Martin');
    expect(card?.textContent).toContain('4 articles');
    page['choose'](JEANNE);
    await settle();
    expect(page['cart'].lines()).toHaveLength(1);
  });

  it('s’ouvre sur la personne quand on vient de l’onglet « Brouillons »', async () => {
    const waiting = [
      { person: JEANNE, content: CONTENT, savedAt: '2026-01-02T09:00:00.000Z', savedByName: null },
    ];
    const { page } = await open((id) => Promise.resolve(draftFor(id)), waiting, 'u1');
    expect(page['person']()).toEqual(JEANNE);
    expect(page['cart'].lines()).toMatchObject([{ sku: 'OPEN', quantity: 4 }]);
  });

  it('un brouillon disparu entre-temps rouvre la recherche', async () => {
    const { page } = await open(() => Promise.resolve(null), [], 'u1');
    expect(page['person']()).toBeNull();
    expect(page['state']()).toBe('ready');
  });

  const DELIVERED = {
    fulfillmentMethod: 'delivery',
    address: { ligne1: '1 rue', ligne2: '', codePostal: '73150', ville: 'Val' },
    deliveryWindow: { start: '14:00', end: '16:00' },
  } as const;
  const PREPAID = {
    mode: 'shop_till_prepaid',
    appChoice: null,
    otherName: '',
    reference: '',
  } as const;

  /** Un brouillon d'avant garde la livraison choisie avant de changer de règlement. */
  it('à payer au retrait, un brouillon livré rouvre au retrait, avec son créneau', async () => {
    const { page, settle } = await open((id) =>
      Promise.resolve(
        draftFor(id, {
          ...DELIVERED,
          pickupAddressId: 'a',
          requestedWindow: { start: '08:00', end: '09:00' },
        }),
      ),
    );
    page['choose'](JEANNE);
    await settle();
    expect(page['route'].fulfillment()).toMatchObject({
      method: 'pickup',
      pickupAddressId: 'a',
      window: { start: '08:00', end: '09:00' },
      issue: null,
    });
  });

  it('un brouillon livré d’avant, sans mode ni complément, se reprend au réglage', async () => {
    const { ligne2: _absent, ...address } = DELIVERED.address;
    const before: Partial<ParticularOrderDraftPayload> = {
      ...DELIVERED,
      // Ce que rend une API qui ne connaît pas encore le complément.
      address: address as ParticularOrderDraftPayload['address'],
      settlement: PREPAID,
    };
    const { page, settle } = await open((id) => Promise.resolve(draftFor(id, before)));
    page['choose'](JEANNE);
    await settle();
    expect(page['route'].fulfillment()).toMatchObject({
      method: 'delivery',
      deliveryAddress: { ligne1: '1 rue', ligne2: '' },
      window: { start: '14:00', end: '16:00' },
      issue: null,
    });
  });

  it('enregistre l’heure de livraison là où un écran d’avant la relit', async () => {
    const { page, settle, click, save } = await open(() => Promise.resolve(null));
    page['choose'](JEANNE);
    page['cart'].add({ sku: 'OPEN', name: 'Croissant', unitPriceMillicents: 90_000 }, 1);
    page['settlementDraft'].mode.set('shop_till_prepaid');
    page['route'].method.set('delivery');
    page['route'].patchAddress(DELIVERED.address);
    page['route'].window.set({ start: '14:00', end: '16:00' });
    await settle();
    await click('[data-save-draft]');
    expect(save.mock.calls[0]?.[1]).toMatchObject({
      fulfillmentMethod: 'delivery',
      requestedWindow: null,
      address: DELIVERED.address,
      deliveryWindow: { start: '14:00', end: '16:00', mode: 'slot' },
    });
  });

  it('un créneau choisi se garde ; proposé seulement, il se repropose à la reprise', async () => {
    const { page, settle, click, save } = await open(() => Promise.resolve(null));
    page['choose'](JEANNE);
    page['cart'].add({ sku: 'OPEN', name: 'Croissant', unitPriceMillicents: 90_000 }, 1);
    await settle();
    expect(page['route'].windowProposed()).toBe(true);
    await click('[data-save-draft]');
    expect(save.mock.calls[0]?.[1].requestedWindow).toBeNull();

    page['route'].window.set({ start: '09:00', end: '10:00' });
    page['route'].windowProposed.set(false);
    await click('[data-save-draft]');
    expect(save.mock.calls[1]?.[1].requestedWindow).toEqual({ start: '09:00', end: '10:00' });
  });
});
