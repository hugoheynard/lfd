import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import type {
  ManualInvoicesQuery,
  ManualInvoiceSummaryView,
  StaffPermission,
} from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../../auth/permissions.store';
import { LegalEntityRecordsService } from '../../../comptabilite/legal-entity-records.service';
import { AdminCompaniesService } from '../../../comptes-clients/admin-companies.service';
import { detail } from '../manual-invoicing.testing';
import { ManualInvoicesService } from '../manual-invoices.service';
import { ManualInvoicingReferencesService } from '../manual-invoicing-references.service';
import { ManualInvoicesPage } from './manual-invoices-page';

/**
 * Les quatre états ; les filtres partent au serveur ; les filtres d'entité et
 * d'activité ne s'offrent que sous `company_finance:read`, la saisie sous
 * `manual_invoices:write` et `company_finance:read`.
 */

function summary(over: Partial<ManualInvoiceSummaryView> = {}): ManualInvoiceSummaryView {
  const { deliveryPeriod: _period, calculation: _calculation, ...rest } = detail();
  return { ...rest, ...over };
}

class FakeApi {
  queries: ManualInvoicesQuery[] = [];
  rows: readonly ManualInvoiceSummaryView[] = [
    summary({
      creditNotes: [
        { id: 'c1', number: 'AV-LFC-2026-0003', issuedOn: '2026-12-12', totalTtcCents: 500 },
      ],
    }),
  ];
  refuse: (() => unknown) | null = null;

  list(query: ManualInvoicesQuery): Promise<{ invoices: readonly ManualInvoiceSummaryView[] }> {
    this.queries.push(query);
    return this.refuse === null
      ? Promise.resolve({ invoices: this.rows })
      : Promise.reject(this.refuse());
  }

  searchOneOffBuyers(): Promise<{ buyers: [] }> {
    return Promise.resolve({ buyers: [] });
  }
}

async function render(
  api: FakeApi,
  granted: readonly StaffPermission[],
): Promise<ComponentFixture<ManualInvoicesPage>> {
  TestBed.configureTestingModule({
    imports: [ManualInvoicesPage],
    providers: [
      provideRouter([]),
      { provide: ManualInvoicesService, useValue: api },
      {
        provide: ManualInvoicingReferencesService,
        useValue: {
          activities: () =>
            Promise.resolve({
              activities: [{ id: 'act', name: 'BTOB - ventes PF', accounts: [] }],
            }),
        },
      },
      {
        provide: LegalEntityRecordsService,
        useValue: {
          list: () => Promise.resolve([{ id: 'le1', name: 'LFC SAS', archivedAt: null }]),
        },
      },
      { provide: AdminCompaniesService, useValue: { list: () => Promise.resolve([]) } },
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
    ],
  });
  const fixture = TestBed.createComponent(ManualInvoicesPage);
  await settle(fixture);
  return fixture;
}

async function settle(fixture: ComponentFixture<ManualInvoicesPage>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

const text = (fixture: ComponentFixture<ManualInvoicesPage>): string =>
  (fixture.nativeElement as HTMLElement).textContent ?? '';

describe('ManualInvoicesPage', () => {
  it('liste les factures, leurs avoirs et le reste avoirable', async () => {
    const fixture = await render(new FakeApi(), ['manual_invoices:read']);
    expect(text(fixture)).toContain('FA-LFC-2026-0042');
    expect(text(fixture)).toContain('AV-LFC-2026-0003');
    expect(text(fixture)).toContain('Jeanne Martin');
  });

  it('dit le vide, sans inviter à recréer quand le serveur a échoué', async () => {
    const empty = new FakeApi();
    empty.rows = [];
    const fixture = await render(empty, ['manual_invoices:read']);
    expect(text(fixture)).toContain('Aucune facture libre');

    TestBed.resetTestingModule();
    const broken = new FakeApi();
    broken.refuse = () => new HttpErrorResponse({ status: 500 });
    const second = await render(broken, ['manual_invoices:read']);
    expect(text(second)).toContain('Impossible de lire les factures libres');
    expect(text(second)).not.toContain('Aucune facture libre');
  });

  it('n’offre ni filtres Finance ni saisie sans leurs droits', async () => {
    const fixture = await render(new FakeApi(), ['manual_invoices:read']);
    expect(fixture.debugElement.queryAll(By.css('fold-listbox'))).toHaveLength(0);
    expect(text(fixture)).not.toContain('Nouvelle facture libre');
  });

  it('envoie le filtre choisi au serveur', async () => {
    const api = new FakeApi();
    const fixture = await render(api, [
      'manual_invoices:read',
      'manual_invoices:write',
      'company_finance:read',
    ]);
    expect(text(fixture)).toContain('Nouvelle facture libre');
    const [entity] = fixture.debugElement.queryAll(By.css('fold-listbox'));
    entity?.triggerEventHandler('valueChange', 'le1');
    await settle(fixture);
    expect(api.queries.at(-1)).toEqual({ legalEntityId: 'le1' });
  });
});
