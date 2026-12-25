import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import type {
  CustomerOrderDetailView,
  CustomerOrderLineView,
  OrderRevisionQuoteLineView,
  OrderRevisionQuotePayload,
  OrderRevisionQuoteView,
} from '@lfd/contracts';
import { By } from '@angular/platform-browser';
import { FoldNumberInputComponent } from 'fold-ng';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../notify.service';
import { LIVE_PICKUP } from '../mes-commandes/order-view.fixture';
import { OrderDoors } from '../shop/order-doors';
import { ServicePoints } from '../shop/pickup-points.store';
import { ShopCatalogue } from '../shop/shop-catalogue.store';
import { contentOf, draftOf } from './revision-draft';
import { OrderRevisionGateway } from './order-revision.gateway';
import { OrderRevisionPage } from './order-revision-page/order-revision-page';

/** La ligne offerte d'une commande qu'on modifie (`plan-cadeaux-de-commande.md`, C8). */

const CIDER_LINE: CustomerOrderLineView = {
  sku: 'CID-001',
  productName: 'Cidre',
  unitPriceMillicents: 0,
  vatRate: 20,
  quantity: 2,
  saleUnit: 'piece',
  lineTotalCents: 0,
  pricing: null,
  allergens: null,
  gift: true,
};

const ORDER: CustomerOrderDetailView = {
  ...LIVE_PICKUP,
  lines: [...LIVE_PICKUP.lines, CIDER_LINE],
  paymentStatus: 'not_required',
  cancellability: { cancellable: false, code: 'too_late', until: null },
  revisability: { revisable: true, until: null },
  revision: 3,
};

function quotedLine(
  sku: string,
  productName: string,
  quantity: number,
): OrderRevisionQuoteLineView {
  return {
    sku,
    productName,
    quantity,
    saleUnit: 'piece',
    unitPriceMillicents: 0,
    vatRate: 5.5,
    lineTotalCents: 0,
    priceFrozen: true,
    refusal: null,
  };
}

/** Le devis du serveur : le cidre suit les croissants, comme le fait la révision. */
function quoteOf(payload: OrderRevisionQuotePayload): OrderRevisionQuoteView {
  const quantity = payload.lines[0]?.quantity ?? 0;
  return {
    revision: 3,
    lines: [quotedLine('VIE-001', 'Croissant', quantity), quotedLine('CID-001', 'Cidre', quantity)],
    subtotalCents: 1_137,
    discountCents: 0,
    deliveryFeeCents: 0,
    lateFeeCents: 0,
    voucherDiscountCents: 0,
    vatCents: 63,
    totalCents: 1_800,
    previousTotalCents: 1_200,
    differenceCents: 600,
    changes: quantity === 2 ? [] : ['lines'],
    discountRefusals: [],
    settlement: { kind: 'as_placed' },
  };
}

async function mount(revised: 'ok' | 'refused') {
  const gateway = {
    order: vi.fn(() => Promise.resolve(ORDER)),
    quote: vi.fn((_id: string, payload: OrderRevisionQuotePayload) =>
      Promise.resolve({ kind: 'ok' as const, value: quoteOf(payload) }),
    ),
    revise: vi.fn(() =>
      Promise.resolve(
        revised === 'ok'
          ? {
              kind: 'ok' as const,
              value: { id: 'ord_9', revision: 4, totalCents: 1_800, previousTotalCents: 1_200 },
            }
          : {
              kind: 'refused' as const,
              refusal: { code: 'orders.gift_exhausted', message: 'Le cadeau n’est plus là.' },
            },
      ),
    ),
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [OrderRevisionPage],
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'ord_9' })) } },
      { provide: OrderRevisionGateway, useValue: gateway },
      {
        provide: ServicePoints,
        useValue: { hydrate: () => Promise.resolve(), pickups: signal([]) },
      },
      {
        provide: ShopCatalogue,
        useValue: { hydrate: () => Promise.resolve(), items: signal([]) },
      },
      { provide: OrderDoors, useValue: {} },
      { provide: NotifyService, useValue: { success: vi.fn(), info: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(OrderRevisionPage);
  const el = fixture.nativeElement as HTMLElement;
  /** Attend le devis suivant, montré : il part après un temps de calme. */
  const rest = async (): Promise<void> => {
    const asked = gateway.quote.mock.calls.length;
    fixture.detectChanges();
    await vi.waitUntil(() => gateway.quote.mock.calls.length > asked, { timeout: 3_000 });
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await rest();
  const input = fixture.debugElement.query(By.directive(FoldNumberInputComponent));
  const setQuantity = (quantity: number): void => {
    (input.componentInstance as FoldNumberInputComponent).value.set(quantity);
  };
  return { el, gateway, rest, setQuantity };
}

const said = (el: HTMLElement): string =>
  (el.querySelector('[data-gift-line]')?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('modifier une commande qui porte un cadeau', () => {
  it('la ligne offerte n’entre pas au brouillon, et n’est pas renvoyée', () => {
    const draft = draftOf(ORDER, []);
    expect(draft.lines.map((line) => line.sku)).toEqual(['VIE-001']);
    expect(contentOf(draft, ORDER)?.lines).toEqual([{ sku: 'VIE-001', quantity: 2 }]);
  });

  it('elle se lit sans se régler, suit le devis, et le reste se modifie', async () => {
    const { el, gateway, rest, setQuantity } = await mount('ok');
    expect(said(el)).toContain('Cidre');
    expect(said(el)).toContain('× 2');
    expect(el.querySelectorAll('[data-gift-line] input, [data-gift-line] button')).toHaveLength(0);

    setQuantity(3);
    await rest();
    expect(said(el)).toContain('× 3');

    el.querySelector<HTMLButtonElement>('[data-submit]')?.click();
    expect(gateway.revise).toHaveBeenCalledWith(
      'ord_9',
      expect.objectContaining({ lines: [{ sku: 'VIE-001', quantity: 3 }] }),
    );
  });

  it('un refus relit le devis sans renvoyer la modification', async () => {
    const { el, gateway, rest, setQuantity } = await mount('refused');
    setQuantity(3);
    await rest();
    const quotes = gateway.quote.mock.calls.length;

    el.querySelector<HTMLButtonElement>('[data-submit]')?.click();
    await rest();

    expect(el.querySelector('[data-submit-refused]')?.textContent).toContain('Le cadeau');
    expect(gateway.quote.mock.calls.length).toBe(quotes + 1);
    expect(gateway.revise).toHaveBeenCalledTimes(1);
  });
});
