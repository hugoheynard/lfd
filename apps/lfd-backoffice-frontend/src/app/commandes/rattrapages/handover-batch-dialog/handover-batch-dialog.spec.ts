import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { HandoverAdjustmentReasonCode, RecordHandoverBatchPayload } from '@lfd/contracts';
import type { UnconfirmedDeliveryView } from '@lfd/backoffice-contracts';
import { FoldDisclosureComponent, FoldListboxComponent, FoldPanelRef } from 'fold-ng';
import { afterEach, describe, expect, it } from 'vitest';

import { B2B_API_BASE } from '../../../api/api-config';
import { HandoverBatchDialog, type HandoverBatchDialogData } from './handover-batch-dialog';

/**
 * Ce que ces cas tiennent : la liste se replie au-delà de cinq ; le jour et
 * l'heure ne s'offrent que sur un jour prévu commun, sinon « chacune à son
 * jour prévu » ; l'envoi se fait par tranches de dix, chacune sa clé ; un 400
 * garde la boîte ouverte ; une coupure arrête les tranches et le rend.
 *
 * L'instant présent est injecté : aucune date n'est comparée au mur.
 */
const NOW = new Date('2026-11-29T10:00:00.000Z');
const URL = `${B2B_API_BASE}/admin/accounting/adjustments/handovers`;

const order = (
  index: number,
  over: Partial<UnconfirmedDeliveryView> = {},
): UnconfirmedDeliveryView => ({
  orderId: `ord_${index}`,
  orderNumber: `CMD-2026-${String(index).padStart(4, '0')}`,
  companyId: 'co_1',
  companyName: 'Café des Arts',
  companyTradeName: '',
  serviceDay: '2026-11-27',
  fulfillmentMethod: 'pickup',
  everOnRound: false,
  proposalPendingSince: null,
  totalHtCents: 4_250,
  awaitingRemainder: false,
  remainderPlannedOn: null,
  ...over,
});

const many = (count: number): UnconfirmedDeliveryView[] =>
  Array.from({ length: count }, (_, index) => order(index + 1));

interface Harness {
  readonly fixture: ComponentFixture<HandoverBatchDialog>;
  readonly http: HttpTestingController;
  readonly closed: { value: unknown };
  readonly page: HTMLElement;
}

function open(orders: readonly UnconfirmedDeliveryView[]): Harness {
  const closed: { value: unknown } = { value: 'open' };
  TestBed.configureTestingModule({
    imports: [HandoverBatchDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: FoldPanelRef, useValue: { close: (value?: unknown) => (closed.value = value) } },
    ],
  });
  const fixture = TestBed.createComponent(HandoverBatchDialog);
  const data: HandoverBatchDialogData = { orders, now: NOW };
  fixture.componentRef.setInput('data', data);
  fixture.detectChanges();
  return {
    fixture,
    http: TestBed.inject(HttpTestingController),
    closed,
    page: fixture.nativeElement as HTMLElement,
  };
}

function choose(
  fixture: ComponentFixture<HandoverBatchDialog>,
  code: HandoverAdjustmentReasonCode,
): void {
  const listbox = fixture.debugElement.query(By.directive(FoldListboxComponent))
    .componentInstance as FoldListboxComponent<HandoverAdjustmentReasonCode>;
  listbox.selectionChange.emit(code);
  fixture.detectChanges();
}

function submit(page: HTMLElement): void {
  page.querySelector<HTMLButtonElement>('[data-batch-submit]')?.click();
}

/** Laisse la promesse d'une tranche se résoudre, puis la suivante partir. */
async function settle(fixture: ComponentFixture<HandoverBatchDialog>): Promise<void> {
  await fixture.whenStable();
  await Promise.resolve();
}

describe('HandoverBatchDialog', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  it('jusqu’à cinq commandes, la liste est à plat ; au-delà, elle se replie', () => {
    const few = open(many(5));
    expect(few.page.querySelectorAll('[data-batch-orders] li')).toHaveLength(5);
    expect(few.fixture.debugElement.query(By.directive(FoldDisclosureComponent))).toBeNull();
    TestBed.resetTestingModule();

    const lot = open(many(6));
    expect(lot.fixture.debugElement.query(By.directive(FoldDisclosureComponent))).not.toBeNull();
    expect(lot.page.textContent).toContain('Les 6 commandes visées');
  });

  it('un jour prévu commun offre le jour et l’heure, et dit ce jour', () => {
    const { page } = open([order(1), order(2)]);

    expect(page.querySelector('[data-batch-day]')).not.toBeNull();
    expect(page.querySelector('[data-batch-sentence]')?.textContent).toContain('27 novembre 2026');
  });

  it('des jours prévus différents : ni jour ni heure, « chacune à son jour prévu »', () => {
    const { page } = open([order(1), order(2, { serviceDay: '2026-11-20' })]);

    expect(page.querySelector('[data-batch-moment]')).toBeNull();
    expect(page.querySelector('[data-batch-sentence]')?.textContent).toContain(
      'Chacune à son jour prévu',
    );
  });

  it('le titre suit la sélection : retrait, livraison, ou les deux', () => {
    const { page } = open([order(1), order(2, { fulfillmentMethod: 'delivery' })]);

    expect(page.querySelector('[data-batch-submit]')?.textContent?.trim()).toBe(
      'Enregistrer le retrait et la livraison',
    );
  });

  it('25 commandes partent en trois tranches, une clé chacune, et rendent tous les sorts', async () => {
    const { fixture, http, closed, page } = open(many(25));
    choose(fixture, 'scan_missed');

    submit(page);
    const keys: string[] = [];
    const sizes: number[] = [];
    for (let chunk = 0; chunk < 3; chunk += 1) {
      await settle(fixture);
      const request = http.expectOne(URL);
      const body = request.request.body as RecordHandoverBatchPayload;
      keys.push(request.request.headers.get('Idempotency-Key') ?? '');
      sizes.push(body.orderIds.length);
      expect(body).toMatchObject({ reasonCode: 'scan_missed', reason: '', handedOverAt: null });
      request.flush({
        results: body.orderIds.map((orderId) => ({
          orderId,
          outcome: 'recorded',
          adjustmentId: `adj_${orderId}`,
        })),
      });
    }
    await settle(fixture);

    expect(sizes).toEqual([10, 10, 5]);
    expect(new Set(keys).size).toBe(3);
    expect(closed.value).toMatchObject({ interrupted: false });
    expect((closed.value as { results: unknown[] }).results).toHaveLength(25);
  });

  /**
   * Régression : jusqu'à 50 commandes, tout partait en une seule requête et
   * l'écran restait à « 0 / N » jusqu'à la fin, sans rien qui bouge.
   */
  it('l’avancement bouge dès la première tranche, même sous cinquante commandes : « 10 / 23 »', async () => {
    const { fixture, http, page } = open(many(23));
    choose(fixture, 'scan_missed');

    submit(page);
    await settle(fixture);
    const first = http.expectOne(URL);
    const ids = (first.request.body as RecordHandoverBatchPayload).orderIds;
    first.flush({
      results: ids.map((orderId) => ({ orderId, outcome: 'refused', message: 'Non réglée.' })),
    });
    await settle(fixture);
    fixture.detectChanges();

    expect(page.querySelector('[data-batch-progress]')?.textContent).toContain('10 / 23');
    expect(page.querySelector('[data-batch-progress] fold-spinner')).not.toBeNull();
    http.expectOne(URL).flush({ results: [] }, { status: 503, statusText: 'Unavailable' });
    await settle(fixture);
  });

  it('une coupure arrête les tranches restantes et rend ce qui est passé', async () => {
    const { fixture, http, closed, page } = open(many(25));
    choose(fixture, 'scan_missed');

    submit(page);
    await settle(fixture);
    const first = http.expectOne(URL);
    const ids = (first.request.body as RecordHandoverBatchPayload).orderIds;
    first.flush({
      results: ids.map((orderId) => ({ orderId, outcome: 'recorded', adjustmentId: 'a' })),
    });
    await settle(fixture);
    http.expectOne(URL).flush(null, { status: 524, statusText: 'Timeout' });
    await settle(fixture);

    http.expectNone(URL);
    expect(closed.value).toMatchObject({ interrupted: true });
    expect((closed.value as { results: unknown[] }).results).toHaveLength(10);
  });

  it('un 400 sur la première tranche n’a rien écrit : le message s’affiche, la boîte reste ouverte', async () => {
    const { fixture, http, closed, page } = open([order(1)]);
    choose(fixture, 'scan_missed');

    submit(page);
    await settle(fixture);
    http
      .expectOne(URL)
      .flush({ message: 'Motif invalide.' }, { status: 400, statusText: 'Bad Request' });
    await settle(fixture);
    fixture.detectChanges();

    expect(closed.value).toBe('open');
    expect(page.querySelector('[data-batch-error]')?.textContent).toContain('Motif invalide.');
  });

  it('chaque ouverture fabrique des clés neuves', async () => {
    const first = open([order(1)]);
    choose(first.fixture, 'scan_missed');
    submit(first.page);
    await settle(first.fixture);
    const a = first.http.expectOne(URL);
    const keyA = a.request.headers.get('Idempotency-Key');
    a.flush({ results: [] });
    await settle(first.fixture);
    TestBed.resetTestingModule();

    const second = open([order(1)]);
    choose(second.fixture, 'scan_missed');
    submit(second.page);
    await settle(second.fixture);
    const b = second.http.expectOne(URL);
    expect(b.request.headers.get('Idempotency-Key')).not.toBe(keyA);
    b.flush({ results: [] });
    await settle(second.fixture);
  });
});
