import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { ManualInvoicesService } from '../manual-invoices.service';
import { detail } from '../manual-invoicing.testing';
import { ManualQuotesService } from '../manual-quotes.service';
import { ManualDocumentsPage } from './manual-documents-page';

const QUOTE = {
  id: 'q1',
  number: 'DV-LFC-2026-000001',
  state: 'invoiced',
  legalEntity: { id: 'le1', name: 'La Folie Coffee SAS' },
  createdOn: '2026-12-10',
  validUntil: '2027-01-10',
  buyerId: 'ob1',
  buyerName: 'Jeanne Martin',
  buyerKind: 'one_off_person',
  activity: { id: 'unclassified', name: 'À ranger' },
  totalHtCents: 1665,
  totalTtcCents: 1757,
  invoice: { id: 'inv1', number: 'FA-LFC-2026-0042' },
};

async function render(
  quotes: () => Promise<unknown>,
  granted: readonly StaffPermission[] = ['manual_invoices:write', 'company_finance:read'],
): Promise<ComponentFixture<ManualDocumentsPage>> {
  TestBed.configureTestingModule({
    imports: [ManualDocumentsPage],
    providers: [
      provideRouter([]),
      { provide: ManualQuotesService, useValue: { list: quotes } },
      {
        provide: ManualInvoicesService,
        useValue: { list: () => Promise.resolve({ invoices: [detail()] }) },
      },
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
    ],
  });
  const fixture = TestBed.createComponent(ManualDocumentsPage);
  fixture.detectChanges();
  await new Promise((resolve) => setTimeout(resolve));
  fixture.detectChanges();
  return fixture;
}

const host = (fixture: ComponentFixture<ManualDocumentsPage>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

describe('ManualDocumentsPage', () => {
  it('mène au devis et à sa facture depuis la même ligne', async () => {
    const page = host(await render(() => Promise.resolve({ quotes: [QUOTE] })));
    const links = [...page.querySelectorAll('fold-data-table a')].map((a) =>
      a.getAttribute('href'),
    );
    expect(links).toEqual(['/finance/devis/q1', '/finance/factures-libres/inv1']);
    expect(page.textContent).toContain('Facturé');
  });

  it('n’offre la saisie qu’à qui peut écrire et lire les entités', async () => {
    const page = host(await render(() => Promise.resolve({ quotes: [] }), []));
    expect(page.textContent).not.toContain('Nouveau devis ou facture');
  });

  it('dit que la liste est illisible, et propose de réessayer', async () => {
    const page = host(await render(() => Promise.reject(new HttpErrorResponse({ status: 500 }))));
    expect(page.textContent).toContain('Impossible de lire la liste');
  });
});
