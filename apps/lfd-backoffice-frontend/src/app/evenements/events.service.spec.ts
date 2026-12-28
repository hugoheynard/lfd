import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { EventOrderPayload, SetEventOrderTermsPayload } from '@lfd/backoffice-contracts';
import { beforeEach, describe, expect, it } from 'vitest';

import { B2B_API_BASE } from '../api/api-config';
import { INTENT_KEY_HEADER } from '../shared/gesture-intents';
import { EventsService } from './events.service';

const BASE = `${B2B_API_BASE}/admin/events`;

describe('EventsService', () => {
  let service: EventsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(EventsService);
    http = TestBed.inject(HttpTestingController);
  });

  it('crée sous la clé du geste', async () => {
    const pending = service.create({ name: 'Mariage', date: '2026-12-12' }, 'k-1');
    const request = http.expectOne(BASE);
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get(INTENT_KEY_HEADER)).toBe('k-1');
    expect(request.request.body).toEqual({ name: 'Mariage', date: '2026-12-12' });
    request.flush({ id: 'evt_1' });
    expect(await pending).toEqual({ id: 'evt_1' });
    http.verify();
  });

  it('dépose la fiche dans le champ `file`, sous la clé du dépôt', async () => {
    const file = new File(['%PDF'], 'fiche.pdf', { type: 'application/pdf' });
    const pending = service.depositSheet('evt 1', file, '2026-12-13', 'k-2');
    const request = http.expectOne(`${BASE}/evt%201/function-sheets`);
    expect(request.request.headers.get(INTENT_KEY_HEADER)).toBe('k-2');
    const body = request.request.body as FormData;
    expect(body.get('file')).toBeInstanceOf(File);
    expect(body.get('day')).toBe('2026-12-13');
    request.flush({ id: 'fs_1' });
    expect(await pending).toEqual({ id: 'fs_1' });
  });

  it('pose le client et le règlement par PUT', async () => {
    const payload: SetEventOrderTermsPayload = {
      companyId: 'cmp_1',
      buyerUserId: 'usr_1',
      settlement: 'transfer',
      deposit: { kind: 'percent', percent: 30 },
    };
    const pending = service.setOrderTerms('evt 1', payload);
    const request = http.expectOne(`${BASE}/evt%201/order-terms`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual(payload);
    request.flush(null, { status: 204, statusText: 'No Content' });
    await pending;
    http.verify();
  });

  it('rattache puis détache un devis par PUT', async () => {
    for (const quoteId of ['q_1', null]) {
      const pending = service.setQuote('evt 1', quoteId);
      const request = http.expectOne(`${BASE}/evt%201/quote`);
      expect(request.request.method).toBe('PUT');
      expect(request.request.body).toEqual({ quoteId });
      request.flush(null);
      await pending;
    }
    http.verify();
  });

  it('ajoute une commande sous sa clé, la modifie par PUT, la retire par DELETE', async () => {
    const payload: EventOrderPayload = {
      name: 'Cocktail',
      day: '2026-12-12',
      time: null,
      fulfillment: { method: 'pickup', pickupAddressId: 'pick_1' },
    };
    const added = service.addOrder('evt 1', payload, 'k-3');
    const post = http.expectOne(`${BASE}/evt%201/orders`);
    expect(post.request.headers.get(INTENT_KEY_HEADER)).toBe('k-3');
    expect(post.request.body).toEqual(payload);
    post.flush({ id: 'ord_1' });
    expect(await added).toEqual({ id: 'ord_1' });

    const revised = service.reviseOrder('evt 1', 'ord_1', payload);
    const put = http.expectOne(`${BASE}/evt%201/orders/ord_1`);
    expect(put.request.method).toBe('PUT');
    put.flush(null);
    await revised;

    const archived = service.archiveOrder('evt 1', 'ord_1');
    const del = http.expectOne(`${BASE}/evt%201/orders/ord_1`);
    expect(del.request.method).toBe('DELETE');
    del.flush(null);
    await archived;
    http.verify();
  });

  it('pose puis efface le client sans compte', async () => {
    const payload = { name: 'Mme Roy', phone: null, email: null };
    const set = service.setContact('evt 1', payload);
    const put = http.expectOne({ url: `${BASE}/evt%201/contact`, method: 'PUT' });
    expect(put.request.body).toEqual(payload);
    put.flush(null);
    await set;
    const cleared = service.clearContact('evt 1');
    http.expectOne({ url: `${BASE}/evt%201/contact`, method: 'DELETE' }).flush(null);
    await cleared;
    http.verify();
  });

  it('enregistre les lignes d’une commande sous leur clé', async () => {
    const payload = { expectedRevision: 2, lines: [] };
    const pending = service.setOrderLines('evt 1', 'ord_1', payload, 'k-4');
    const put = http.expectOne({ url: `${BASE}/evt%201/orders/ord_1/lines`, method: 'PUT' });
    expect(put.request.headers.get(INTENT_KEY_HEADER)).toBe('k-4');
    expect(put.request.body).toEqual(payload);
    put.flush(null);
    await pending;
    http.verify();
  });

  it('retire une fiche par DELETE, et modifie par PATCH', async () => {
    const archived = service.archiveSheet('evt_1', 'fs_1');
    const del = http.expectOne(`${BASE}/evt_1/function-sheets/fs_1`);
    expect(del.request.method).toBe('DELETE');
    del.flush(null);
    await archived;

    const revised = service.revise('evt_1', { name: 'Gala' });
    const patch = http.expectOne(`${BASE}/evt_1`);
    expect(patch.request.method).toBe('PATCH');
    expect(patch.request.body).toEqual({ name: 'Gala' });
    patch.flush(null);
    await revised;
    http.verify();
  });

  it('émet un bon sous la clé de l’émission, l’annule et lit son PDF en blob', async () => {
    const payload = { supplierId: 'lfc', expectedLinesRevision: 4 };
    const issued = service.issuePurchaseOrder('evt 1', 'ord_1', payload, 'k-9');
    const request = http.expectOne(`${BASE}/evt%201/orders/ord_1/purchase-orders`);
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get(INTENT_KEY_HEADER)).toBe('k-9');
    expect(request.request.body).toEqual(payload);
    request.flush({ id: 'bon_1' });
    expect(await issued).toEqual({ id: 'bon_1' });

    const cancelled = service.cancelPurchaseOrder('evt 1', 'bon_1');
    http
      .expectOne({ method: 'POST', url: `${BASE}/evt%201/purchase-orders/bon_1/cancel` })
      .flush(null);
    await cancelled;

    const file = service.purchaseOrderFile('evt 1', 'bon_1');
    const pdf = http.expectOne({
      method: 'GET',
      url: `${BASE}/evt%201/purchase-orders/bon_1/pdf`,
    });
    expect(pdf.request.responseType).toBe('blob');
    pdf.flush(new Blob(['%PDF']));
    expect(await file).toBeInstanceOf(Blob);
    http.verify();
  });
});
