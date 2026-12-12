import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import type {
  ManualQuotesQuery,
  ManualQuotesView,
  StaffPermission,
} from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../../auth/permissions.store';
import { ManualQuotesService } from '../manual-quotes.service';
import { ManualQuotesPage } from './manual-quotes-page';

/** La liste des devis : état, validité, facture liée ; l'échec ne se lit pas comme le vide. */

const VIEW: ManualQuotesView = {
  quotes: [
    {
      id: 'q1',
      number: 'DV-LFC-2026-000001',
      state: 'invoiced',
      legalEntity: { id: 'le1', name: 'La Folie Coffee SAS' },
      createdOn: '2026-12-12',
      validUntil: '2027-01-11',
      buyerId: 'c1',
      buyerName: 'Boulangerie du Port',
      buyerKind: 'company',
      activity: { id: 'act', name: 'BTOB - ventes PF' },
      totalHtCents: 1000,
      totalTtcCents: 1200,
      invoice: { id: 'inv1', number: 'FA-LFC-2026-000009' },
    },
  ],
};

class FakeApi {
  readonly asked: ManualQuotesQuery[] = [];
  fail = false;
  list(query: ManualQuotesQuery): Promise<ManualQuotesView> {
    this.asked.push(query);
    return this.fail ? Promise.reject(new Error('down')) : Promise.resolve(VIEW);
  }
}

async function render(api: FakeApi, granted: readonly StaffPermission[]) {
  TestBed.configureTestingModule({
    imports: [ManualQuotesPage],
    providers: [
      provideRouter([]),
      { provide: ManualQuotesService, useValue: api },
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
    ],
  });
  const fixture = TestBed.createComponent(ManualQuotesPage);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('ManualQuotesPage', () => {
  it('liste les devis, leur état et leur facture', async () => {
    const text = (await render(new FakeApi(), ['manual_invoices:read'])).textContent ?? '';
    expect(text).toContain('DV-LFC-2026-000001');
    expect(text).toContain('Facturé');
    expect(text).toContain('FA-LFC-2026-000009');
    expect(text).not.toContain('Nouveau devis');
  });

  it('dit l’échec, pas le vide', async () => {
    const api = new FakeApi();
    api.fail = true;
    const text = (await render(api, ['manual_invoices:read'])).textContent ?? '';
    expect(text).toContain('Impossible de lire les devis');
  });

  it('offre « Nouveau devis » à qui peut écrire et lire les entités', async () => {
    const text =
      (
        await render(new FakeApi(), [
          'manual_invoices:read',
          'manual_invoices:write',
          'company_finance:read',
        ])
      ).textContent ?? '';
    expect(text).toContain('Nouveau devis');
  });
});
