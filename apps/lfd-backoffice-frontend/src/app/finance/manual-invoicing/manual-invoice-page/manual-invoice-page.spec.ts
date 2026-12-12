import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import type { ManualInvoiceDetailView, StaffPermission } from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../../auth/permissions.store';
import { IssuedInvoicesService } from '../../../comptabilite/issued-invoices.service';
import { NotifyService } from '../../../notify.service';
import { detail } from '../manual-invoicing.testing';
import { ManualInvoicesService } from '../manual-invoices.service';
import { ManualInvoicePage } from './manual-invoice-page';

/**
 * Chargement, introuvable, erreur ; le PDF s'offre sous `b2b_accounting:read`,
 * l'avoir sous `manual_invoices:write` et s'il reste quelque chose à reprendre.
 */

class FakeApi {
  answer: () => Promise<ManualInvoiceDetailView> = () => Promise.resolve(detail());
  one(): Promise<ManualInvoiceDetailView> {
    return this.answer();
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
      { provide: IssuedInvoicesService, useValue: { document: () => Promise.resolve(new Blob()) } },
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

  it('n’offre ni PDF ni avoir sans les droits', async () => {
    const fixture = await render(new FakeApi(), ['manual_invoices:read']);
    expect(host(fixture).querySelector('[data-manual-invoice-pdf]')).toBeNull();
    expect(host(fixture).querySelector('[data-manual-invoice-credit]')).toBeNull();
  });

  it('offre le PDF et l’avoir avec les droits, et ouvre le panneau sur la facture', async () => {
    const opened: unknown[] = [];
    const fixture = await render(
      new FakeApi(),
      ['manual_invoices:read', 'manual_invoices:write', 'b2b_accounting:read'],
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
