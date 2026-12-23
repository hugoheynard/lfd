import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type {
  FolieEventEventView,
  SetFolieEventPaymentPayload,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { ticketType } from '../__tests__/after-sale-fixtures';
import { event, notifyDouble, permissions, refusal, settle } from '../__tests__/fixtures';
import { simulation } from '../__tests__/sale-fixtures';
import { SalesService } from '../data/sales.service';
import { TicketedEventsService } from '../data/ticketed-events.service';
import type { PaymentDraft } from '../data/payment-draft';
import { SalePaymentCard } from '../sale-payment-card/sale-payment-card';
import { EventSalePage } from './event-sale-page';

const WRITER: readonly StaffPermission[] = [
  'folie_event_programme:read',
  'folie_event_programme:write',
];

async function render(
  one: (id: string) => Promise<FolieEventEventView>,
  granted: readonly StaffPermission[] = WRITER,
) {
  const publicationGaps = vi.fn(async (_id: string) => ({ missing: [] }));
  const simulate = vi.fn(async (_id: string) => simulation());
  const setPayment = vi.fn(
    async (_id: string, _payload: SetFolieEventPaymentPayload): Promise<void> => undefined,
  );
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      permissions(...granted),
      notifyDouble().provider,
      { provide: TicketedEventsService, useValue: { one } },
      {
        provide: SalesService,
        useValue: {
          publicationGaps,
          simulation: simulate,
          setPayment,
          promoCodes: async () => [],
          priceHistory: async () => ({ changes: [], truncated: false }),
          salesCurve: async () => ({ ticketTypes: [] }),
          funnel: async () => ({ totals: [], counts: [] }),
          cardAccounts: async () => ({ accounts: ['compte-a'] }),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(EventSalePage);
  fixture.componentRef.setInput('id', 'ev_1');
  const redraw = async () => {
    for (let turn = 0; turn < 3; turn += 1) {
      await fixture.whenStable();
      await settle();
    }
    await fixture.whenStable();
  };
  await redraw();
  const root = fixture.nativeElement as HTMLElement;
  const payment = (): SalePaymentCard =>
    fixture.debugElement.query(By.directive(SalePaymentCard)).componentInstance;
  const disabled = (selector: string) => root.querySelector<HTMLButtonElement>(selector)?.disabled;
  return { root, redraw, payment, disabled, publicationGaps, simulate, setPayment };
}

/** Une saisie, comme les champs partagés l'écrivent. */
function edit(card: SalePaymentCard, change: Partial<PaymentDraft>): void {
  card.draft.update((draft) => ({ ...draft, ...change }));
}

const origin = (handEdited: boolean) => ({
  recurringEventId: 'rec_1',
  day: '2030-01-10',
  handEdited,
});

describe('EventSalePage', () => {
  it('le parcours des acheteurs demande le droit des inscrits', async () => {
    const { root } = await render(async () => event());
    expect(root.querySelector('app-fe-promo-codes-card')).not.toBeNull();
    expect(root.querySelector('app-fe-funnel-card')).toBeNull();
    TestBed.resetTestingModule();
    const allowed = await render(async () => event(), [...WRITER, 'folie_event_guests:read']);
    expect(allowed.root.querySelector('app-fe-funnel-card')).not.toBeNull();
  });

  it('nomme l’événement et ramène à sa fiche', async () => {
    const { root } = await render(async () => event());
    expect(root.querySelector('h1')?.textContent).toContain('Vente — Soirée');
    expect(root.querySelector('fold-back-link a')?.getAttribute('href')).toBe(
      '/folie-event/evenements/ev_1',
    );
  });

  it('ce qui manque pour publier ne se montre qu’en brouillon', async () => {
    const draft = await render(async () => event());
    expect(draft.root.querySelector('app-fe-publication-gaps-card')).not.toBeNull();
    TestBed.resetTestingModule();
    const online = await render(async () => event({ status: 'published' }));
    expect(online.root.querySelector('app-fe-publication-gaps-card')).toBeNull();
  });

  it('une date qui suit encore mène aux réglages de son rendez-vous', async () => {
    const { root } = await render(async () => event({ origin: origin(false) }));
    expect(root.querySelector('[data-to-recurring]')?.getAttribute('href')).toBe(
      '/folie-event/rendez-vous/rec_1/modifier',
    );
  });

  it('prévient qu’une date quittera son rendez-vous, seulement si on peut la modifier', async () => {
    for (const [held, granted, warned] of [
      [event({ origin: origin(false) }), WRITER, true],
      [event({ origin: origin(true) }), WRITER, false],
      [event(), WRITER, false],
      [event({ origin: origin(false), status: 'published' }), WRITER, false],
      [event({ origin: origin(false), status: 'cancelled' }), WRITER, false],
      [event({ origin: origin(false) }), ['folie_event_programme:read'], false],
    ] as const) {
      TestBed.resetTestingModule();
      const { root } = await render(async () => held, granted);
      expect(root.querySelector('[data-recurring]') !== null).toBe(warned);
    }
  });

  it('modifiable avec le droit d’écrire, jusqu’à l’annulation', async () => {
    for (const [status, granted, editable] of [
      ['paused', WRITER, true],
      ['archived', WRITER, false],
      ['published', ['folie_event_programme:read'], false],
    ] as const) {
      TestBed.resetTestingModule();
      const { root } = await render(async () => event({ status }), granted);
      expect(root.querySelector('[data-save]') !== null).toBe(editable);
    }
  });

  it('après un enregistrement, tout se relit et la saisie en cours reste', async () => {
    const ticketTypes = [ticketType(1500)];
    let answer = (_event: FolieEventEventView): void => undefined;
    const one = vi
      .fn((_id: string) => Promise.resolve(event({ ticketTypes })))
      .mockResolvedValueOnce(event({ ticketTypes }))
      .mockReturnValueOnce(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
    const { redraw, payment, disabled, publicationGaps, simulate } = await render(one);
    expect(disabled('[data-terms]')).toBe(false);
    edit(payment(), { holdMinutes: 15 });
    await payment().save();
    edit(payment(), { vatRate: '10' });
    await redraw();
    expect(disabled('[data-terms]')).toBe(true);
    answer(event({ version: 8, ticketTypes, payment: { ...event().payment, holdMinutes: 15 } }));
    await redraw();
    expect(disabled('[data-terms]')).toBe(false);
    expect(payment().draft().vatRate).toBe('10');
    expect(payment().canSave()).toBe(true);
    expect(publicationGaps).toHaveBeenCalledTimes(2);
    expect(simulate).toHaveBeenCalledTimes(2);
  });

  it('une relecture ratée se dit, retient les envois, et se rejoue', async () => {
    const one = vi
      .fn(async (_id: string) => event({ version: 8, ticketTypes: [ticketType(1500)] }))
      .mockResolvedValueOnce(event({ ticketTypes: [ticketType(1500)] }))
      .mockRejectedValueOnce(refusal('Base en maintenance.'));
    const { root, redraw, payment, disabled } = await render(one);
    edit(payment(), { holdMinutes: 15 });
    await payment().save();
    await redraw();
    expect(root.querySelector('[data-reread-error]')?.textContent).toContain('maintenance');
    expect(disabled('[data-terms]')).toBe(true);
    root.querySelector<HTMLButtonElement>('[data-reread]')?.click();
    await redraw();
    expect(root.querySelector('[data-reread-error]')).toBeNull();
    expect(disabled('[data-terms]')).toBe(false);
  });

  it('un échec de chargement se dit dans les mots du serveur, et se réessaie', async () => {
    const one = vi
      .fn(async (_id: string) => event())
      .mockRejectedValueOnce(refusal('Événement introuvable.'));
    const { root, redraw } = await render(one);
    expect(root.textContent).toContain('Événement introuvable.');
    root.querySelector<HTMLButtonElement>('[data-retry]')?.click();
    await redraw();
    expect(root.querySelector('app-fe-sale-payment-card')).not.toBeNull();
  });
});
