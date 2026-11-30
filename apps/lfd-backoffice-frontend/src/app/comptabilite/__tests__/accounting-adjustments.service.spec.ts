import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { B2B_API_BASE } from '../../api/api-config';
import { INTENT_KEY_HEADER } from '../../shared/gesture-intents';
import { AccountingAdjustmentsService } from '../accounting-adjustments.service';

/**
 * Le pointage par le transport : la fenêtre des clôtures en paramètres,
 * l'instant d'une clôture encodé dans le chemin, la clé d'intention sur les
 * deux gestes, et le réglage lu puis posé.
 */

const BASE = `${B2B_API_BASE}/admin/accounting/adjustments`;
const CLOSES_AT = '2026-11-30T23:00:00.000Z';
const ENCODED = encodeURIComponent(CLOSES_AT);

describe('AccountingAdjustmentsService — pointage', () => {
  let service: AccountingAdjustmentsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AccountingAdjustmentsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('lit les clôtures de l’entité dans la fenêtre demandée', async () => {
    const read = service.closures('le_1', '2026-10-25', '2027-01-31');
    const request = http.expectOne((r) => r.url === `${BASE}/closures`);
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('entityId')).toBe('le_1');
    expect(request.request.params.get('from')).toBe('2026-10-25');
    expect(request.request.params.get('to')).toBe('2027-01-31');
    request.flush({
      entityId: 'le_1',
      hold: { holds: false, enabledFrom: null },
      closures: [],
      truncated: false,
    });
    expect((await read).truncated).toBe(false);
  });

  it('lit un client dans sa clôture, l’instant encodé dans le chemin', async () => {
    const read = service.closurePayer('le_1', CLOSES_AT, 'co_1');
    const request = http.expectOne((r) => r.url === `${BASE}/closures/${ENCODED}/companies/co_1`);
    expect(request.request.params.get('entityId')).toBe('le_1');
    request.flush({ payerCompanyId: 'co_1', groups: [] });
    expect((await read).payerCompanyId).toBe('co_1');
  });

  it('pointe la sélection sous sa clé d’intention', async () => {
    const sent = service.pointOrders(
      CLOSES_AT,
      'co_1',
      { orderIds: ['o1', 'o2'], note: 'vu' },
      'k-1',
    );
    const request = http.expectOne(`${BASE}/closures/${ENCODED}/companies/co_1/pointage`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ orderIds: ['o1', 'o2'], note: 'vu' });
    expect(request.request.headers.get(INTENT_KEY_HEADER)).toBe('k-1');
    request.flush(null, { status: 204, statusText: 'No Content' });
    await sent;
  });

  it('dépointe un bon sous sa clé d’intention', async () => {
    const sent = service.retractPointage('o1', 'k-2');
    const request = http.expectOne(`${BASE}/orders/o1/pointage/retraction`);
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get(INTENT_KEY_HEADER)).toBe('k-2');
    request.flush(null, { status: 204, statusText: 'No Content' });
    await sent;
  });

  it('lit et pose le réglage « Le pointage retient la facture »', async () => {
    const url = `${B2B_API_BASE}/admin/accounting/settings/pointage`;
    const read = service.pointageHold();
    http.expectOne({ method: 'GET', url }).flush({ holds: true, enabledFrom: CLOSES_AT });
    expect(await read).toEqual({ holds: true, enabledFrom: CLOSES_AT });

    const written = service.setPointageHold(false);
    const request = http.expectOne({ method: 'PUT', url });
    expect(request.request.body).toEqual({ holds: false });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await written;
  });
});

/**
 * La validation à deux par le transport : l'aperçu ne porte la commande
 * gardée que pour un doublon, la liste dit le sort et « les miennes », et
 * chaque écriture part sous sa clé d'intention.
 */
describe('AccountingAdjustmentsService — propositions', () => {
  let service: AccountingAdjustmentsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AccountingAdjustmentsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  const preview = `${BASE}/orders/ord_1/observed-cancellation/preview`;

  it('lit l’aperçu d’une cause, sans commande gardée hors doublon', async () => {
    const read = service.previewObservedCancellation('ord_1', 'customer_absent', null);
    const request = http.expectOne((r) => r.url === preview);
    expect(request.request.params.get('cause')).toBe('customer_absent');
    expect(request.request.params.has('keptOrderId')).toBe(false);
    request.flush({ kind: 'refused', code: 'x', message: 'Non.' });
    expect((await read).kind).toBe('refused');
  });

  it('lit l’aperçu d’un doublon avec sa commande gardée', async () => {
    const read = service.previewObservedCancellation('ord_1', 'duplicate', 'ord_2');
    const request = http.expectOne((r) => r.url === preview);
    expect(request.request.params.get('keptOrderId')).toBe('ord_2');
    request.flush({ kind: 'refused', code: 'x', message: 'Non.' });
    await read;
  });

  it('propose sous sa clé d’intention', async () => {
    const payload = {
      cause: 'customer_absent' as const,
      keptOrderId: null,
      reason: '',
      notifyCustomer: false,
      seen: { regime: 'account' as const, totalCents: 4_250, capturedCents: 0 },
    };
    const sent = service.proposeObservedCancellation('ord_1', payload, 'k-3');
    const request = http.expectOne(`${BASE}/orders/ord_1/observed-cancellation/proposal`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(payload);
    expect(request.request.headers.get(INTENT_KEY_HEADER)).toBe('k-3');
    request.flush({ id: 'prop_1' }, { status: 201, statusText: 'Created' });
    expect((await sent).id).toBe('prop_1');
  });

  it('lit l’aperçu du livré corrigé en POST, le livré dans le corps', async () => {
    const departing = [{ sku: 'VIE-001-1', quantity: 3 }];
    const read = service.previewDeliveredCorrection('ord 1', departing);
    const request = http.expectOne(`${BASE}/orders/ord%201/delivered-correction/preview`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ departing });
    expect(request.request.headers.has(INTENT_KEY_HEADER)).toBe(false);
    request.flush({ kind: 'refused', code: 'x', message: 'Non remise.' });
    expect((await read).kind).toBe('refused');
  });

  it('propose un livré corrigé sous sa clé d’intention', async () => {
    const payload = {
      departing: [{ sku: 'VIE-001-1', quantity: 3 }],
      reasonCode: 'shortfall_not_declared' as const,
      reason: '',
      seen: { billableBeforeCents: 4_250, billableAfterCents: 2_550 },
    };
    const proposed = service.proposeDeliveredCorrection('ord_1', payload, 'k-7');
    const request = http.expectOne(`${BASE}/orders/ord_1/delivered-correction/proposal`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(payload);
    expect(request.request.headers.get(INTENT_KEY_HEADER)).toBe('k-7');
    request.flush({ id: 'prop_2' });
    expect((await proposed).id).toBe('prop_2');
  });

  it('lit l’aperçu d’un complément, et le propose sous sa clé', async () => {
    const lines = [{ sku: 'VIE-001-1', quantity: 2, saleUnit: 'piece' as const }];
    const read = service.previewSupplement('ord_1', lines);
    const preview = http.expectOne(`${BASE}/orders/ord_1/supplement/preview`);
    expect(preview.request.method).toBe('POST');
    expect(preview.request.body).toEqual({ lines });
    preview.flush({ kind: 'refused', code: 'x', message: 'Engagée.' });
    await read;

    const seen = { totalHtCents: 250, totalCents: 264, unitPrices: [] };
    const proposed = service.proposeSupplement(
      'ord_1',
      { lines, reasonCode: 'other', reason: 'En plus', seen },
      'k-8',
    );
    const proposal = http.expectOne(`${BASE}/orders/ord_1/supplement/proposal`);
    expect(proposal.request.headers.get(INTENT_KEY_HEADER)).toBe('k-8');
    proposal.flush({ id: 'prop_3' });
    expect((await proposed).id).toBe('prop_3');
  });

  it('lit l’aperçu d’un remplacement, et le propose sous sa clé', async () => {
    const articles = {
      lines: [
        {
          replaced: { sku: 'BAG-001-1', quantity: 2 },
          replacement: { sku: 'PAI-002-1', quantity: 2, saleUnit: 'piece' as const },
        },
      ],
      pricing: 'as_ordered' as const,
    };
    const read = service.previewSubstitution('ord_1', articles);
    const preview = http.expectOne(`${BASE}/orders/ord_1/substitution/preview`);
    expect(preview.request.method).toBe('POST');
    expect(preview.request.body).toEqual(articles);
    preview.flush({ kind: 'refused', code: 'x', message: 'Autre taux.' });
    await read;

    const seen = {
      correction: { billableBeforeCents: 4_250, billableAfterCents: 3_800 },
      supplement: { totalHtCents: 427, totalCents: 450, unitPrices: [] },
      ceilingCents: 0,
      pricing: 'as_ordered' as const,
    };
    const proposed = service.proposeSubstitution(
      'ord_1',
      { ...articles, reasonCode: 'substitution_not_declared', reason: '', seen },
      'k-9',
    );
    const proposal = http.expectOne(`${BASE}/orders/ord_1/substitution/proposal`);
    expect(proposal.request.body).toMatchObject({ lines: articles.lines, seen });
    expect(proposal.request.headers.get(INTENT_KEY_HEADER)).toBe('k-9');
    proposal.flush({ id: 'prop_4' });
    expect((await proposed).id).toBe('prop_4');
  });

  it('lit les propositions : un sort, les miennes, une page', async () => {
    const read = service.proposals({ status: 'pending', mine: true, page: 2, pageSize: 50 });
    const request = http.expectOne((r) => r.url === `${BASE}/proposals`);
    expect(request.request.params.get('status')).toBe('pending');
    expect(request.request.params.get('mine')).toBe('true');
    expect(request.request.params.get('page')).toBe('2');
    expect(request.request.params.get('pageSize')).toBe('50');
    request.flush({ proposals: [], total: 0, page: 2, pageSize: 50 });
    expect((await read).page).toBe(2);
  });

  it('lit toutes les propositions quand aucun sort n’est demandé', async () => {
    const read = service.proposals({ status: null, mine: false, page: 1, pageSize: 1 });
    const request = http.expectOne((r) => r.url === `${BASE}/proposals`);
    expect(request.request.params.has('status')).toBe(false);
    expect(request.request.params.get('mine')).toBe('false');
    request.flush({ proposals: [], total: 3, page: 1, pageSize: 1 });
    expect((await read).total).toBe(3);
  });

  it('valide, refuse et retire sous leur clé d’intention', async () => {
    const approved = service.approveProposal('prop_1', 'k-4');
    const approval = http.expectOne(`${BASE}/proposals/prop_1/approval`);
    expect(approval.request.method).toBe('POST');
    expect(approval.request.headers.get(INTENT_KEY_HEADER)).toBe('k-4');
    approval.flush({ adjustmentId: 'adj_1', alreadyApproved: false, result: {} });
    expect((await approved).adjustmentId).toBe('adj_1');

    const rejected = service.rejectProposal('prop_1', { note: 'Non' }, 'k-5');
    const rejection = http.expectOne(`${BASE}/proposals/prop_1/rejection`);
    expect(rejection.request.body).toEqual({ note: 'Non' });
    expect(rejection.request.headers.get(INTENT_KEY_HEADER)).toBe('k-5');
    rejection.flush(null, { status: 204, statusText: 'No Content' });
    await rejected;

    const withdrawn = service.withdrawProposal('prop_1', 'k-6');
    const withdrawal = http.expectOne(`${BASE}/proposals/prop_1/withdrawal`);
    expect(withdrawal.request.headers.get(INTENT_KEY_HEADER)).toBe('k-6');
    withdrawal.flush(null, { status: 204, statusText: 'No Content' });
    await withdrawn;
  });
});
