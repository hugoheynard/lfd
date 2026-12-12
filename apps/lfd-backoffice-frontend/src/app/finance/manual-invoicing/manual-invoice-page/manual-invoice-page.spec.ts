import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import type { ManualInvoiceDetailView, StaffPermission } from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { detail } from '../manual-invoicing.testing';
import { ManualInvoicesService } from '../manual-invoices.service';
import { ManualInvoicePage } from './manual-invoice-page';

/**
 * Chargement, introuvable, erreur ; le PDF de la facture et de ses avoirs
 * s'offre sous `manual_invoices:read` et se lit sur la route des factures
 * libres, l'avoir sous `manual_invoices:write` et s'il reste quelque chose à
 * reprendre.
 */

class FakeApi {
  answer: () => Promise<ManualInvoiceDetailView> = () => Promise.resolve(detail());
  readonly documents: string[] = [];
  one(): Promise<ManualInvoiceDetailView> {
    return this.answer();
  }
  document(invoiceId: string): Promise<Blob> {
    this.documents.push(invoiceId);
    return Promise.resolve(new Blob());
  }
}

async function render(
  api: FakeApi,
  granted: readonly StaffPermission[],
  opened: unknown[] = [],
): Promise<ComponentFixture<ManualInvoicePage>> {
  TestBed.configureTestingModule({
    imports: [ManualInvoicePage],
    providers: [
      provideRouter([]),
      { provide: ManualInvoicesService, useValue: api },
      { provide: NotifyService, useValue: { success: () => undefined, error: () => undefined } },
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
      {
        provide: FoldPanelHostService,
        useValue: {
          open: (_c: unknown, config: { data: unknown }) => {
            opened.push(config.data);
            return { closed: Promise.resolve(false) };
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ManualInvoicePage);
  fixture.componentRef.setInput('id', 'inv1');
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

const host = (fixture: ComponentFixture<ManualInvoicePage>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

describe('ManualInvoicePage', () => {
  it('montre la facture, sa livraison et son calcul', async () => {
    const fixture = await render(new FakeApi(), ['manual_invoices:read']);
    const text = host(fixture).textContent ?? '';
    expect(text).toContain('Facture FA-LFC-2026-0042');
    expect(text).toContain('Jeanne Martin');
    expect(text).toContain('Particulier');
    expect(text).toContain('Du ');
    expect(text).toContain('Aucun avoir');
  });

  it('n’offre pas l’avoir sans le droit d’écrire ; le PDF s’offre sous la seule lecture', async () => {
    const fixture = await render(new FakeApi(), ['manual_invoices:read']);
    expect(host(fixture).querySelector('[data-manual-invoice-pdf]')).not.toBeNull();
    expect(host(fixture).querySelector('[data-manual-invoice-credit]')).toBeNull();
  });

  it('télécharge le PDF de la facture et celui d’un avoir par la route des factures libres', async () => {
    const api = new FakeApi();
    api.answer = () =>
      Promise.resolve(
        detail({
          creditNotes: [
            {
              id: 'cn1',
              number: 'AV-LFC-2026-0001',
              issuedOn: '2026-12-12',
              totalTtcCents: 500,
              notice: { state: 'held', sentAt: null, recipients: [] },
            },
          ],
        }),
      );
    const fixture = await render(api, ['manual_invoices:read']);
    host(fixture).querySelector<HTMLButtonElement>('[data-manual-invoice-pdf]')?.click();
    await fixture.whenStable();
    host(fixture).querySelector<HTMLButtonElement>('[data-credit-note-pdf]')?.click();
    await fixture.whenStable();
    expect(api.documents).toEqual(['inv1', 'cn1']);
  });

  it('offre l’avoir avec le droit d’écrire, et ouvre le panneau sur la facture', async () => {
    const opened: unknown[] = [];
    const fixture = await render(
      new FakeApi(),
      ['manual_invoices:read', 'manual_invoices:write'],
      opened,
    );
    expect(host(fixture).querySelector('[data-manual-invoice-pdf]')).not.toBeNull();
    host(fixture).querySelector<HTMLButtonElement>('[data-manual-invoice-credit]')?.click();
    await fixture.whenStable();
    expect(opened).toEqual([
      { invoiceId: 'inv1', number: 'FA-LFC-2026-0042', remainingCreditableCents: 1757 },
    ]);
  });

  it('n’offre pas d’avoir quand rien ne reste', async () => {
    const api = new FakeApi();
    api.answer = () => Promise.resolve(detail({ remainingCreditableCents: 0, nothingDue: true }));
    const fixture = await render(api, ['manual_invoices:read', 'manual_invoices:write']);
    expect(host(fixture).querySelector('[data-manual-invoice-credit]')).toBeNull();
  });

  it('dit « introuvable » sur un 404, et propose de réessayer sur une panne', async () => {
    const api = new FakeApi();
    api.answer = () => Promise.reject(new HttpErrorResponse({ status: 404 }));
    const fixture = await render(api, ['manual_invoices:read']);
    expect(host(fixture).textContent).toContain('Facture libre introuvable');

    TestBed.resetTestingModule();
    const broken = new FakeApi();
    broken.answer = () => Promise.reject(new HttpErrorResponse({ status: 500 }));
    const second = await render(broken, ['manual_invoices:read']);
    expect(host(second).textContent).toContain('Impossible de lire la facture');
  });

  it('attend sa donnée derrière un chargement', async () => {
    const api = new FakeApi();
    api.answer = () => new Promise(() => undefined);
    const rendered = await render(api, ['manual_invoices:read']);
    expect(host(rendered).querySelector('fold-loading')).not.toBeNull();
  });
});
