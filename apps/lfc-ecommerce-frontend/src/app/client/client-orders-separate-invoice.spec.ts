import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { OrderSettlement, PlaceOrderPayload, PlacedOrderResponse } from '@lfd/contracts';

import { ClientCart } from './cart/client-cart.service';
import { ClientSeparateInvoice } from './cart/separate-invoice.service';
import { loyaltyDouble, provideLoyalty } from './client-loyalty.fixture';
import { provideRecognised } from './client-orders.fixture';
import { ClientOrders } from './client-orders.service';
import { provideWorkspace, workspaceDouble } from './client-workspace.fixture';
import { TOMMEUSES } from './mon-compte/account.fixture';
import { OrderContextStore } from './order-context.store';
import { hydrateWith, TEST_CATALOGUE } from './shop/shop-catalogue.fixture';
import { ShopCatalogue } from './shop/shop-catalogue.store';

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

const PLACED: PlacedOrderResponse = {
  id: 'ord_1',
  orderNumber: 'CMD-0007',
  settlement: 'account',
};

describe('passer commande — la facture à part', () => {
  let http: HttpTestingController;
  let separate: ClientSeparateInvoice;
  let orders: ClientOrders;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideLoyalty(loyaltyDouble()),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideWorkspace(workspaceDouble('cmp_1', [{ ...TOMMEUSES, id: 'cmp_1' }])),
        provideRecognised(),
      ],
    });
    hydrateWith(TestBed.inject(ShopCatalogue), TEST_CATALOGUE);
    http = TestBed.inject(HttpTestingController);
    orders = TestBed.inject(ClientOrders);
    separate = TestBed.inject(ClientSeparateInvoice);
    compose();
    separate.ensure();
    await answer(true);
  });

  function compose(): void {
    TestBed.inject(OrderContextStore).choice.set({
      mode: 'pickup',
      place: 'Le Labo',
      at: 'au Labo',
      address: 'Route de la Balme, Val d’Isère',
      pickupAddressId: 'pick_labo',
      slot: '7 h – 8 h',
      window: { start: '07:00', end: '08:00' },
      date: '2026-09-07',
    });
    TestBed.inject(ClientCart).add('VIE-001');
  }

  async function answer(accepted: boolean): Promise<void> {
    await tick();
    http.expectOne((r) => r.url.endsWith('/me/separate-invoice')).flush({ accepted });
    await tick();
  }

  async function send(settlement: OrderSettlement | null) {
    const placing = orders.place(settlement);
    await tick();
    const request = http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/orders'));
    return { placing, request, body: request.request.body as PlaceOrderPayload };
  }

  it('cochée, au compte : le champ part, et le choix se vide', async () => {
    separate.choose(true);
    const { placing, request, body } = await send('account');
    request.flush({ ...PLACED, separateInvoice: true });
    const order = await placing;

    expect(body.separateInvoice).toBe(true);
    expect(body.settlement).toBe('account');
    expect(order?.separateInvoice).toBe(true);
    expect(orders.latest()?.separateInvoice).toBe(true);
    expect(separate.chosen()).toBe(false);
  });

  it('cochée puis payée par carte : le champ ne part pas, et le choix se vide', async () => {
    separate.choose(true);
    const { placing, request, body } = await send('card');
    request.flush({ ...PLACED, settlement: 'card' });
    await placing;

    expect('separateInvoice' in body).toBe(false);
    expect(separate.chosen()).toBe(false);
  });

  it('non cochée : le champ ne part pas', async () => {
    const { placing, request, body } = await send('account');
    request.flush(PLACED);
    await placing;

    expect('separateInvoice' in body).toBe(false);
  });

  it('un rejeu sans facture à part : la commande suit la réponse, pas la case', async () => {
    separate.choose(true);
    const { placing, request } = await send('account');
    request.flush(PLACED);
    const order = await placing;

    expect(order !== null && 'separateInvoice' in order).toBe(false);
  });

  it('refusée : la phrase du serveur, la case relue, et le même envoi sans le champ', async () => {
    separate.choose(true);
    const first = await send('account');
    first.request.flush(
      { code: 'separate_invoice.not_accepted', message: 'Appelez-nous pour cette facture.' },
      { status: 409, statusText: 'Conflict' },
    );

    expect(await first.placing).toBeNull();
    expect(orders.refusal()).toBe('Appelez-nous pour cette facture.');
    expect(separate.chosen()).toBe(false);
    expect(TestBed.inject(ClientCart).isEmpty()).toBe(false);
    await answer(false);
    expect(separate.accepted()).toBe(false);

    const second = await send('account');
    second.request.flush(PLACED);
    await second.placing;
    expect('separateInvoice' in second.body).toBe(false);
    // La même clé : si le premier envoi avait abouti, le serveur le rejouerait.
    expect(second.body.idempotencyKey).toBe(first.body.idempotencyKey);
  });

  it('un autre refus garde la case cochée', async () => {
    separate.choose(true);
    const { placing, request } = await send('account');
    request.flush(
      { code: 'orders.cutoff.past', message: 'Trop tard.' },
      { status: 409, statusText: 'Conflict' },
    );
    await placing;

    expect(separate.chosen()).toBe(true);
  });
});
