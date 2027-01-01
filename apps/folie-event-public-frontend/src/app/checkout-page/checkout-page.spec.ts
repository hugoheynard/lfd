import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import type { FolieEventSelectionView } from '@lfd/folie-event-contracts';

import { CardDesk, type CardAttempt, type CardProgress } from '../shared/purchase/card-desk';
import { CheckoutPage } from './checkout-page';

const API = '/api/lfd/folie-event/public';
const SELECTION = `${API}/selections/sel_1`;
const MINUTE_MS = 60_000;

const selection = (over: Partial<FolieEventSelectionView> = {}): FolieEventSelectionView => {
  const now = Date.now();
  return {
    id: 'sel_1',
    state: 'open',
    payment: 'none',
    readAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 10 * MINUTE_MS).toISOString(),
    payingUntil: null,
    lines: [
      {
        id: 'l1',
        sessionId: 's',
        ticketTypeId: 'a',
        count: 2,
        unitPriceCents: 1500,
        paidUnitPriceCents: 1500,
        vatRatePercent: 5.5,
        resale: false,
      },
    ],
    totalCents: 3000,
    discountCents: 0,
    promo: null,
    billing: null,
    terms: { versionId: 'v1', minimumAge: 18, entryConditions: null, entryPrint: 'p1' },
    ...over,
  };
};
const PAYING = { state: 'paying', payment: 'engaged' } as const;

/** Un prestataire de carte : ce qu'il dit avant, puis après l'essai. */
class FakeDesk {
  before: CardProgress = 'to_pay';
  after: CardAttempt = { progress: 'sent', message: null };
  readonly shown = vi.fn();
  open() {
    return Promise.resolve({
      progress: () => Promise.resolve(this.before),
      show: this.shown,
      pay: () => Promise.resolve(this.after),
    });
  }
}

function open(kept: object | null = { id: 'sel_1', secret: 'mien', keptAt: Date.now() }) {
  localStorage.clear();
  if (kept !== null) {
    localStorage.setItem('folie-event:achat:soiree', JSON.stringify(kept));
  }
  const desk = new FakeDesk();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: ActivatedRoute, useValue: { snapshot: { fragment: 'soiree' } } },
      { provide: CardDesk, useValue: desk },
    ],
  });
  const fixture = TestBed.createComponent(CheckoutPage);
  fixture.detectChanges();
  const host: HTMLElement = fixture.nativeElement;
  const http = TestBed.inject(HttpTestingController);
  const seen = (name: string) => host.querySelector(`[data-${name}]`);
  const appears = (name: string) =>
    vi.waitFor(() => {
      TestBed.tick();
      expect(seen(name)).not.toBeNull();
    });
  const answer = (over: Partial<FolieEventSelectionView>) =>
    vi.waitFor(() => {
      TestBed.tick();
      http.expectOne(SELECTION).flush(selection(over));
    });
  const paymentStarts = (amountCents = 3000) =>
    vi.waitFor(() => {
      TestBed.tick();
      http.expectOne(`${SELECTION}/pay`).flush({ purchaseId: 'p', amountCents, collection: {} });
    });
  return { desk, host, http, seen, appears, answer, paymentStarts };
}

describe('la page d’achat', () => {
  it('envoie le secret dans l’en-tête, jamais dans une adresse', () => {
    const { request } = open().http.expectOne(SELECTION);
    expect(request.headers.get('x-folie-event-selection-token')).toBe('mien');
    expect(request.urlWithParams).not.toContain('mien');
  });

  it('sans sélection gardée, ne demande rien', async () => {
    const { http, appears } = open(null);
    await appears('nothing');
    http.expectNone(SELECTION);
  });

  it('montre le temps qui reste avant de payer, plus une fois payé', async () => {
    const before = open();
    await before.answer({});
    await before.appears('total');
    expect(before.host.querySelector('app-countdown')?.textContent).toMatch(/^(10:00|9:59)$/u);
    expect(before.seen('no-withdrawal')).not.toBeNull();
    TestBed.resetTestingModule();
    const after = open();
    await after.answer({ state: 'paying', payment: 'paid' });
    await after.appears('paid');
    expect(after.host.querySelector('app-countdown')).toBeNull();
    expect(after.host.querySelector('h1')?.textContent).toContain('tu viens');
  });

  it('garde le champ du code fermé tant qu’on ne le demande pas', async () => {
    const page = open();
    await page.answer({});
    await page.appears('promo');
    expect(page.host.querySelector('form.promo')).toBeNull();
    page.host.querySelector<HTMLButtonElement>('[data-promo]')?.click();
    TestBed.tick();
    expect(page.host.querySelector('form.promo')).not.toBeNull();
  });

  it('la case des conditions, puis le paiement : ce qui était affiché part tel quel', async () => {
    const page = open();
    await page.answer({
      billing: {
        line1: '3 rue des Arcs',
        line2: null,
        postalCode: '73700',
        city: 'Bourg',
        countryCode: 'FR',
        companyName: null,
        siren: null,
        vatNumber: null,
      },
    });
    await page.appears('terms');
    expect(page.host.textContent).toContain('moins de 18 ans');
    const pay = page.host.querySelector<HTMLButtonElement>('[data-to-card]');
    expect(pay?.disabled).toBe(true);
    page.host.querySelector<HTMLInputElement>('[data-terms] input')?.click();
    await vi.waitFor(() => {
      TestBed.tick();
      expect(pay?.disabled).toBe(false);
    });
    pay?.closest('form')?.dispatchEvent(new Event('submit'));
    page.http.expectOne(`${SELECTION}/billing`).flush(null);
    await vi.waitFor(() => {
      const sent = page.http.expectOne(`${SELECTION}/terms`);
      expect(sent.request.body).toEqual({ versionId: 'v1', entryPrint: 'p1' });
      sent.flush(null);
    });
    await page.paymentStarts();
  });

  it('un vendeur sans conditions de vente : rien ne se paie, et l’écran le dit', async () => {
    const page = open();
    await page.answer({ terms: null });
    await page.appears('no-terms');
    expect(page.host.querySelector<HTMLButtonElement>('[data-to-card]')?.disabled).toBe(true);
  });

  it('montre le total de l’API', async () => {
    const page = open();
    await page.answer({});
    await page.appears('total');
    expect(page.seen('total')?.textContent).toMatch(/30,00\s€/u);
    expect(page.seen('expired')).toBeNull();
  });

  it.each([
    ['paid', 'paid'],
    ['without_tickets', 'without-tickets'],
    ['refunded', 'refunded'],
  ] as const)(
    'échue mais argent « %s » : ne propose jamais de recommencer',
    async (payment, name) => {
      const page = open();
      await page.answer({ state: 'expired', payment, lines: [], totalCents: 0 });
      await page.appears(name);
      expect(page.host.textContent).not.toContain('Recommencer');
    },
  );

  it('échue sans débit : le dit, et ramène à la soirée', async () => {
    const page = open();
    await page.answer({ state: 'expired' });
    await page.appears('expired');
    expect(page.host.querySelector('a')?.getAttribute('href')).toBe('/evenements/soiree');
  });

  it('page rechargée après le débit : attend, sans montrer la carte', async () => {
    const page = open();
    page.desk.before = 'sent';
    await page.answer(PAYING);
    await page.paymentStarts();
    await page.appears('waiting');
    expect(page.desk.shown).not.toHaveBeenCalled();
    expect(page.host.textContent).toContain('Paiement reçu');
  });

  it('paie, puis lit « payé » sur l’API', async () => {
    const page = open();
    await page.answer(PAYING);
    await page.paymentStarts();
    await vi.waitFor(() => expect(page.desk.shown).toHaveBeenCalled());
    page.host.querySelector<HTMLButtonElement>('[data-pay]')?.click();
    await page.appears('waiting');
    expect(page.seen('paid')).toBeNull();
    await page.answer({ state: 'paid', payment: 'paid' });
    await page.appears('paid');
  });

  it('carte refusée : la phrase de la banque, et la carte reste', async () => {
    const page = open();
    page.desk.after = { progress: 'to_pay', message: 'Fonds insuffisants.' };
    await page.answer(PAYING);
    await page.paymentStarts();
    await vi.waitFor(() => expect(page.desk.shown).toHaveBeenCalled());
    page.host.querySelector<HTMLButtonElement>('[data-pay]')?.click();
    await page.appears('refusal');
    expect(page.seen('refusal')?.textContent).toContain('Fonds insuffisants');
    expect(page.host.querySelector('form')?.hidden).toBe(false);
  });

  it('issue inconnue : dit de ne pas payer de nouveau', async () => {
    const page = open();
    page.desk.after = { progress: 'unknown', message: null };
    await page.answer(PAYING);
    await page.paymentStarts();
    await vi.waitFor(() => expect(page.desk.shown).toHaveBeenCalled());
    page.host.querySelector<HTMLButtonElement>('[data-pay]')?.click();
    await page.appears('waiting');
    expect(page.host.textContent).toContain('ne paie pas de');
  });

  it('un montant débité différent du total vu se dit avant de payer', async () => {
    const page = open();
    await page.answer(PAYING);
    await page.paymentStarts(4500);
    await page.appears('changed-amount');
    expect(page.host.querySelector('[data-pay]')?.textContent).toMatch(/45,00\s€/u);
  });

  it('paiement annulé par l’échéance : relit, et dit que rien n’est débité', async () => {
    const page = open();
    page.desk.before = 'cancelled';
    await page.answer(PAYING);
    await page.paymentStarts();
    await page.answer({ state: 'expired' });
    await page.appears('expired');
  });
});
