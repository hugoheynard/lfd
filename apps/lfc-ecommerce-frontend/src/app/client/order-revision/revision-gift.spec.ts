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
import { FoldComboboxComponent, FoldNumberInputComponent } from 'fold-ng';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../notify.service';
import { LIVE_PICKUP } from '../mes-commandes/order-view.fixture';
import { OrderDoors } from '../shop/order-doors';
import { ServicePoints } from '../shop/pickup-points.store';
import { TEST_CATALOGUE } from '../shop/shop-catalogue.fixture';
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

/** Le même article payé (2) ET offert (3) : la commande, et son devis. */
const OFFERED_CROISSANTS = {
  sku: 'VIE-001',
  productName: 'Croissant',
  quantity: 3,
  unitValueMillicents: 56_850,
  unitValueTtcCents: null,
};
const SAME_ARTICLE: CustomerOrderDetailView = {
  ...ORDER,
  lines: [
    ...LIVE_PICKUP.lines,
    { ...CIDER_LINE, sku: 'VIE-001', productName: 'Croissant', quantity: 3 },
  ],
  gifts: [{ ...OFFERED_CROISSANTS, vatRate: 5.5, allergens: null }],
};

function sameArticleQuoteOf(payload: OrderRevisionQuotePayload): OrderRevisionQuoteView {
  const bought = payload.lines.find((line) => line.sku === 'VIE-001')?.quantity ?? 0;
  return {
    ...quoteOf(payload),
    lines: [
      { ...quotedLine('VIE-001', 'Croissant', bought), lineTotalCents: 1_137 },
      { ...quotedLine('VIE-001', 'Croissant', 4), gift: true },
    ],
    gifts: [{ ...OFFERED_CROISSANTS, quantity: 4 }],
  };
}

async function mount(
  revised: 'ok' | 'refused',
  order: CustomerOrderDetailView = ORDER,
  quoted: (payload: OrderRevisionQuotePayload) => OrderRevisionQuoteView = quoteOf,
) {
  const gateway = {
    order: vi.fn(() => Promise.resolve(order)),
    quote: vi.fn((_id: string, payload: OrderRevisionQuotePayload) =>
      Promise.resolve({ kind: 'ok' as const, value: quoted(payload) }),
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
        useValue: { hydrate: () => Promise.resolve(), items: signal(TEST_CATALOGUE.items) },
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
  const addable = (): readonly string[] =>
    (
      fixture.debugElement.query(By.directive(FoldComboboxComponent))
        .componentInstance as FoldComboboxComponent<{ readonly sku: string }>
    )
      .options()
      .map((option) => option.value.sku);
  return { el, gateway, rest, setQuantity, addable };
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

  it('le même article payé et offert : le payé garde son prix, l’offert sa ligne', async () => {
    const { el, gateway, addable } = await mount('ok', SAME_ARTICLE, sameArticleQuoteOf);

    expect(gateway.quote.mock.calls.at(-1)?.[1].lines).toEqual([{ sku: 'VIE-001', quantity: 2 }]);
    // Régression : la ligne offerte écrasait la payée, qui se lisait à 0,00 €.
    const paid = el.querySelectorAll('[data-line]');
    expect(paid).toHaveLength(1);
    expect(paid[0]?.textContent).toContain('11,37');
    expect(el.querySelectorAll('[data-gift-line]')).toHaveLength(1);
    expect(said(el)).toContain('× 4');
    // L'article offert est vendu : il s'achète aussi.
    expect(addable()).toContain('VIE-001');
  });

  it('le cadeau que le devis ne porte plus disparaît, même si son article est acheté', async () => {
    const { el } = await mount('ok', SAME_ARTICLE, (payload) => {
      const { gifts: _gifts, ...quote } = sameArticleQuoteOf(payload);
      return { ...quote, lines: quote.lines.slice(0, 1) };
    });
    expect(el.querySelector('[data-gift-line]')).toBeNull();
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
