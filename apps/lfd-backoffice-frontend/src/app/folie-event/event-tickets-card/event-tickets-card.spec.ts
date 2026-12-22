import { TestBed } from '@angular/core/testing';
import type {
  FolieEventEventView,
  FolieEventTicketTypeView,
  SetFolieEventTicketTypesPayload,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { event, notifyDouble, refusal } from '../__tests__/fixtures';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { EventTicketsCard } from './event-tickets-card';

function ticket(id: string, priceCents: number): FolieEventTicketTypeView {
  return {
    id,
    name: { fr: `Tarif ${id}` },
    priceCents,
    quota: null,
    maxPerOrder: 4,
    salesOpenAt: null,
    salesCloseAt: { day: '2030-01-10', time: '20:00' },
    vatRatePercent: null,
    resolvedVatRatePercent: null,
    floorCents: null,
    ceilingCents: null,
    hidden: false,
    steps: [],
  };
}

async function render(held: FolieEventEventView) {
  const setTicketTypes = vi.fn(
    async (_id: string, _payload: SetFolieEventTicketTypesPayload) => undefined,
  );
  const { provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [provider, { provide: TicketedEventsService, useValue: { setTicketTypes } }],
  });
  const fixture = TestBed.createComponent(EventTicketsCard);
  fixture.componentRef.setInput('event', held);
  fixture.componentRef.setInput('editable', true);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, setTicketTypes, changed };
}

describe('EventTicketsCard', () => {
  it('un tarif neuf attend son nom ; un prix illisible bloque « Enregistrer »', async () => {
    const { card } = await render(event());
    card.add();
    expect(card.canSave()).toBe(false);
    card.set(0, { name: { fr: 'Entrée', en: '' } });
    expect(card.canSave()).toBe(true);
    card.set(0, { price: '12,345' });
    expect(card.canSave()).toBe(false);
  });

  it('une date de vente sans son heure bloque « Enregistrer »', async () => {
    const { card } = await render(event({ ticketTypes: [ticket('a', 1000)] }));
    card.set(0, { openDay: '2030-01-01' });
    expect(card.canSave()).toBe(false);
    card.set(0, { openTime: '09:00' });
    expect(card.canSave()).toBe(true);
  });

  it('monter un tarif l’échange avec celui du dessus ; le premier ne monte pas', async () => {
    const { card } = await render(event({ ticketTypes: [ticket('a', 1000), ticket('b', 500)] }));
    card.raise(0);
    expect(card.drafts().map(({ id }) => id)).toEqual(['a', 'b']);
    card.raise(1);
    expect(card.drafts().map(({ id }) => id)).toEqual(['b', 'a']);
  });

  it('envoie la liste dans l’ordre, en centimes, avec la version vue', async () => {
    const { card, setTicketTypes, changed } = await render(
      event({ ticketTypes: [ticket('a', 1000), ticket('b', 500)] }),
    );
    card.raise(1);
    card.add();
    card.set(2, { name: { fr: ' Gratuit ', en: '' }, price: '0' });
    await card.save();
    expect(setTicketTypes).toHaveBeenCalledExactlyOnceWith('ev_1', {
      version: 7,
      ticketTypes: [
        {
          id: 'b',
          name: { fr: 'Tarif b' },
          priceCents: 500,
          quota: null,
          maxPerOrder: 4,
          salesOpenAt: null,
          salesCloseAt: { day: '2030-01-10', time: '20:00' },
        },
        {
          id: 'a',
          name: { fr: 'Tarif a' },
          priceCents: 1000,
          quota: null,
          maxPerOrder: 4,
          salesOpenAt: null,
          salesCloseAt: { day: '2030-01-10', time: '20:00' },
        },
        {
          name: { fr: 'Gratuit' },
          priceCents: 0,
          quota: null,
          maxPerOrder: 6,
          salesOpenAt: null,
          salesCloseAt: null,
        },
      ],
    });
    expect(changed).toHaveBeenCalledOnce();
  });

  /** Régression : relire l'événement, même identique, effaçait la saisie en cours des autres cartes. */
  it('relire l’événement sans changement garde la saisie en cours', async () => {
    const { fixture, card } = await render(event({ ticketTypes: [ticket('a', 1000)] }));
    card.set(0, { price: '15' });
    fixture.componentRef.setInput('event', event({ ticketTypes: [ticket('a', 1000)] }));
    await fixture.whenStable();
    expect(card.drafts()[0]?.price).toBe('15');
  });

  it('un prix posé à la main se dit sur son tarif, et sur lui seul', async () => {
    const byHand = {
      id: 'm_1',
      fromRank: null,
      fromAt: { day: '2030-01-02', time: '10:00' },
      priceCents: 3000,
      byHand: true,
    };
    const { root } = await render(
      event({ ticketTypes: [{ ...ticket('a', 2000), steps: [byHand] }, ticket('b', 500)] }),
    );
    const said = root.querySelectorAll('[data-price-in-force]');
    expect(said).toHaveLength(1);
    expect(said[0]?.textContent).toMatch(/30,00/u);
  });

  it('garde le refus de l’API sous les yeux', async () => {
    const { fixture, card, root, setTicketTypes, changed } = await render(
      event({ ticketTypes: [ticket('a', 1000)] }),
    );
    setTicketTypes.mockRejectedValueOnce(refusal('Un prix ne se change plus après une vente.'));
    card.set(0, { price: '15' });
    await card.save();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('après une vente');
    expect(changed).not.toHaveBeenCalled();
  });
});
