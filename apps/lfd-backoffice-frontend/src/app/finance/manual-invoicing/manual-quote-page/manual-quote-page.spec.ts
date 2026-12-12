import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it } from 'vitest';

import type { ManualQuoteDetailView, StaffPermission } from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { CALCULATION } from '../manual-invoicing.testing';
import { ManualQuotesService } from '../manual-quotes.service';
import { ManualQuotePage } from './manual-quote-page';

/** Les gestes suivent l'état du devis et le droit d'écrire ; « Facturer » ouvre la facture. */

function quote(over: Partial<ManualQuoteDetailView> = {}): ManualQuoteDetailView {
  return {
    id: 'q1',
    number: 'DV-LFC-2026-000001',
    state: 'sent',
    legalEntity: { id: 'le1', name: 'La Folie Coffee SAS' },
    createdOn: '2026-12-12',
    validUntil: '2027-01-11',
    buyerId: 'ob1',
    buyerName: 'Jeanne Martin',
    buyerKind: 'one_off_person',
    activity: { id: 'act', name: 'BTOB - ventes PF' },
    totalHtCents: 1665,
    totalTtcCents: 1757,
    invoice: null,
    payload: {
      legalEntityId: 'le1',
      activityId: 'act',
      buyer: { kind: 'one_off_existing', oneOffBuyerId: 'ob1' },
      deliveredOn: '2026-12-20',
      payment: { choice: 'transfer' },
      validUntil: '2027-01-11',
      entries: [],
    },
    deliveryPeriod: { start: '2026-12-20', end: '2026-12-20' },
    calculation: CALCULATION,
    sentAt: '2026-12-12T09:00:00.000Z',
    declineReason: null,
    duplicatedFrom: null,
    notice: { state: 'held', sentAt: null, recipients: ['jeanne@martin.test'] },
    ...over,
  };
}

class FakeApi {
  answer: () => Promise<ManualQuoteDetailView> = () => Promise.resolve(quote());
  readonly derived: string[] = [];
  one(): Promise<ManualQuoteDetailView> {
    return this.answer();
  }
  derive(_id: string, gesture: string): Promise<string> {
    this.derived.push(gesture);
    return Promise.resolve('inv9');
  }
}

async function render(
  api: FakeApi,
  granted: readonly StaffPermission[],
): Promise<ComponentFixture<ManualQuotePage>> {
  TestBed.configureTestingModule({
    imports: [ManualQuotePage],
    providers: [
      provideRouter([]),
      { provide: ManualQuotesService, useValue: api },
      { provide: NotifyService, useValue: { success: () => undefined, error: () => undefined } },
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
    ],
  });
  const fixture = TestBed.createComponent(ManualQuotePage);
  fixture.componentRef.setInput('id', 'q1');
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

const host = (fixture: ComponentFixture<ManualQuotePage>): HTMLElement =>
  fixture.nativeElement as HTMLElement;
const WRITE: readonly StaffPermission[] = ['manual_invoices:read', 'manual_invoices:write'];

describe('ManualQuotePage', () => {
  it('montre le devis envoyé, sa validité, et ses gestes de réponse', async () => {
    const fixture = await render(new FakeApi(), WRITE);
    const text = host(fixture).textContent ?? '';
    expect(text).toContain('Devis DV-LFC-2026-000001');
    expect(text).toContain('Envoyé');
    expect(host(fixture).querySelector('[data-quote-invoice-action]')).not.toBeNull();
    expect(host(fixture).querySelector('[data-quote-notice-send]')).not.toBeNull();
    expect(host(fixture).querySelector('[data-quote-send]')).toBeNull();
  });

  it('un devis expiré ne se facture plus : seule la duplication reste', async () => {
    const api = new FakeApi();
    api.answer = () => Promise.resolve(quote({ state: 'expired' }));
    const fixture = await render(api, WRITE);
    expect(host(fixture).textContent).toContain('Expiré');
    expect(host(fixture).querySelector('[data-quote-invoice-action]')).toBeNull();
    expect(host(fixture).querySelector('[data-quote-duplicate]')).not.toBeNull();
  });

  it('un brouillon s’envoie ; sans le droit d’écrire, aucun geste', async () => {
    const api = new FakeApi();
    api.answer = () => Promise.resolve(quote({ state: 'draft', notice: null, sentAt: null }));
    expect(host(await render(api, WRITE)).querySelector('[data-quote-send]')).not.toBeNull();
    TestBed.resetTestingModule();
    const reader = await render(new FakeApi(), ['manual_invoices:read']);
    expect(host(reader).querySelector('[data-quote-duplicate]')).toBeNull();
    expect(host(reader).querySelector('[data-quote-pdf]')).not.toBeNull();
  });

  it('dit « introuvable » sur un 404', async () => {
    const api = new FakeApi();
    api.answer = () => Promise.reject(new HttpErrorResponse({ status: 404 }));
    expect(host(await render(api, WRITE)).textContent).toContain('Devis introuvable');
  });

  it('dupliquer ouvre le brouillon neuf', async () => {
    const api = new FakeApi();
    const fixture = await render(api, WRITE);
    const router = TestBed.inject(Router);
    const opened: unknown[] = [];
    router.navigate = (commands: readonly unknown[]) => {
      opened.push(commands);
      return Promise.resolve(true);
    };
    host(fixture).querySelector<HTMLButtonElement>('[data-quote-duplicate]')?.click();
    await fixture.whenStable();
    expect(api.derived).toEqual(['duplicate']);
    expect(opened).toEqual([['/finance/devis', 'inv9']]);
  });
});
