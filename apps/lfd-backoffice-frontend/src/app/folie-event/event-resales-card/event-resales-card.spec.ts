import { TestBed } from '@angular/core/testing';
import type { FolieEventResaleView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settle } from '../__tests__/fixtures';
import { plain } from '../__tests__/refund-fixtures';
import { TicketingService } from '../data/ticketing.service';
import { EventResalesCard, RESALES_PAGE_SIZE } from './event-resales-card';

/** Aucune de ces dates n'est comparée à l'horloge. */
function resale(id: string, change: Partial<FolieEventResaleView> = {}): FolieEventResaleView {
  return {
    id,
    state: 'listed',
    sellerName: 'Ada Lovelace',
    sellerEmail: 'ada@test.fr',
    ticketCode: 'ABCD-2345',
    ticketTypeName: { fr: 'Entrée' },
    startsAt: '2030-01-10T21:00:00.000Z',
    price: 'seller',
    askedCents: 1200,
    paidCents: 1500,
    feeCents: 100,
    listedAt: '2030-01-05T10:00:00.000Z',
    settledAt: null,
    heldUntil: null,
    sale: null,
    ...change,
  };
}

async function render(
  held: readonly FolieEventResaleView[],
  { canRead = true, total = held.length } = {},
) {
  const resales = vi.fn(async (_id: string, page: { offset: number; limit: number }) => ({
    items: held,
    total,
    ...page,
  }));
  TestBed.configureTestingModule({
    providers: [{ provide: TicketingService, useValue: { resales } }],
  });
  const fixture = TestBed.createComponent(EventResalesCard);
  fixture.componentRef.setInput('eventId', 'ev_1');
  fixture.componentRef.setInput('canRead', canRead);
  const redraw = async () => {
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
  };
  await redraw();
  const root: HTMLElement = fixture.nativeElement;
  return { fixture, card: fixture.componentInstance, root, redraw, resales };
}

describe('EventResalesCard', () => {
  it('sans le droit des inscrits, le nomme et ne lit rien', async () => {
    const { root, resales } = await render([], { canRead: false });
    expect(plain(root.querySelector('[data-missing-right]'))).toContain('Folie Events — Inscrits');
    expect(resales).not.toHaveBeenCalled();
  });

  it('dit qui vend, à quel prix, et les frais promis', async () => {
    const { root } = await render([resale('rl_1')]);
    const row = root.querySelector('[data-resale]');
    expect(plain(row)).toContain('ada@test.fr · Billet ABCD-2345 · Entrée');
    expect(plain(row)).toContain('à 12,00 €, 1,00 € de frais. Payé 15,00 € par le vendeur.');
    expect(root.querySelector('[data-outcome]')).toBeNull();
  });

  it('vendu : l’acheteur, et ce que le vendeur a reçu ou attend encore', async () => {
    const sale = { buyerName: 'Bob', soldCents: 1200, dueCents: 1100, refunded: true };
    const { root } = await render([
      resale('rl_1', { state: 'sold', sale }),
      resale('rl_2', { state: 'sold', sale: { ...sale, refunded: false } }),
    ]);
    const [paid, waiting] = [...root.querySelectorAll('[data-outcome]')].map(plain);
    expect(paid).toBe('Acheté 12,00 € par Bob. 11,00 € rendus au vendeur, sur sa carte.');
    expect(waiting).toContain('11,00 € encore dus au vendeur : voyez « À rembourser »');
  });

  it('tenu par un acheteur, le dit au lieu de « En vente »', async () => {
    const { card } = await render([resale('rl_1', { heldUntil: '2030-01-06T10:15:00.000Z' })]);
    expect(card.rows()[0]?.badge.label).toBe('En cours d’achat');
    expect(card.rows()[0]?.outcome).toContain('en train de l’acheter');
  });

  it('une page de plus se demande à la suite', async () => {
    const { card, redraw, resales } = await render([resale('rl_1')], { total: 45 });
    card.page.set(2);
    await redraw();
    expect(resales).toHaveBeenLastCalledWith('ev_1', {
      offset: RESALES_PAGE_SIZE,
      limit: RESALES_PAGE_SIZE,
    });
  });

  it('une lecture en panne se réessaie', async () => {
    const { root, card, redraw, resales } = await render([resale('rl_1')]);
    resales.mockRejectedValueOnce(new Error('panne'));
    await card.load();
    await redraw();
    root.querySelector<HTMLButtonElement>('[data-retry]')?.click();
    await redraw();
    expect(root.querySelectorAll('[data-resale]')).toHaveLength(1);
  });
});
