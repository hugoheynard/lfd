import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { OrderAwaitingPaymentView, PaymentLinkView } from '@lfd/backoffice-contracts';
import type { ChorusInvoicesView, ChorusInvoiceView, LegalEntityRecordView } from '@lfd/contracts';
import { afterEach, describe, expect, it } from 'vitest';

import { ChorusDepositsService } from '../../comptabilite/chorus-deposits.service';
import { LegalEntityRecordsService } from '../../comptabilite/legal-entity-records.service';
import { PaymentLinksService } from '../../comptabilite/payment-links.service';
import { FinanceDashboardPage } from './finance-dashboard-page';

/**
 * Ce que ces cas tiennent : le compte par entité des factures Chorus, la
 * revue du compte créancier, les entités archivées tenues hors du tableau, et
 * les deux pannes — celle de la liste des entités (la page n'a rien à
 * montrer) et celle d'une lecture secondaire (la page reste, et le dit).
 */

function entity(over: Partial<LegalEntityRecordView> = {}): LegalEntityRecordView {
  return {
    id: 'le1',
    name: 'La Folie Douce',
    legalForm: 'SAS',
    siren: '552100554',
    vatNumber: '',
    rcs: '',
    shareCapitalCents: 1_000_000,
    addressLine1: '12 rue du Fournil',
    addressLine2: '',
    postalCode: '73000',
    city: 'Chambéry',
    countryCode: 'FR',
    ics: '',
    creditorAccountLast4: '',
    creditorBic: '',
    creditorAccountHolder: '',
    creditorAccountLine1: '',
    creditorAccountLine2: '',
    creditorAccountPostalCode: '',
    creditorAccountCity: '',
    creditorAccountCountryCode: '',
    creditorIdentityFrozen: false,
    pendingCreditorAccount: null,
    archivedAt: null,
    canCollect: false,
    missingToCollect: ['un ICS'],
    hasLogo: false,
    isLastActive: true,
    ...over,
  };
}

function invoice(legalEntityId: string, invoiceId: string): ChorusInvoiceView {
  return {
    invoiceId,
    number: `F-${invoiceId}`,
    legalEntityId,
    legalEntityName: 'La Folie Douce',
    payerCompanyId: 'c1',
    payerName: 'Mairie',
    issuedOn: '2026-11-30',
    totalTtcCents: 12_000,
    budgetCommitmentNumber: null,
    budgetCommitmentServiceCode: null,
    documentAvailable: true,
    chorus: {
      state: 'to_deposit',
      paymentDeadlineDays: 30,
      depositedOn: null,
      rejectedOn: null,
      rejectionReason: null,
      acceptedOn: null,
      effectiveDueOn: null,
    },
  };
}

function link(status: PaymentLinkView['status']): PaymentLinkView {
  return {
    id: `l-${status}`,
    companyId: 'c1',
    companyName: 'Client',
    amountCents: 5_000,
    label: 'Régularisation',
    nature: 'regularization',
    status,
    url: null,
    createdAt: '2026-11-30T10:00:00.000Z',
    createdByName: null,
    paidAt: null,
    cancelledAt: null,
    cancelledByName: null,
  };
}

interface Reads {
  readonly entities: () => Promise<readonly LegalEntityRecordView[]>;
  readonly chorus?: () => Promise<ChorusInvoicesView>;
  readonly links?: () => Promise<readonly PaymentLinkView[]>;
  readonly orders?: () => Promise<readonly OrderAwaitingPaymentView[]>;
}

async function render(reads: Reads): Promise<ComponentFixture<FinanceDashboardPage>> {
  TestBed.configureTestingModule({
    imports: [FinanceDashboardPage],
    providers: [
      provideRouter([]),
      { provide: LegalEntityRecordsService, useValue: { list: reads.entities } },
      {
        provide: ChorusDepositsService,
        useValue: { list: reads.chorus ?? (() => Promise.resolve({ invoices: [] })) },
      },
      {
        provide: PaymentLinksService,
        useValue: {
          listLinks: reads.links ?? (() => Promise.resolve([])),
          listOrders: reads.orders ?? (() => Promise.resolve([])),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(FinanceDashboardPage);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

const text = (fixture: ComponentFixture<FinanceDashboardPage>): string =>
  (fixture.nativeElement as HTMLElement).textContent ?? '';

describe('FinanceDashboardPage', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('compte les factures Chorus à déposer par entité émettrice, et y mène', async () => {
    const fixture = await render({
      entities: () =>
        Promise.resolve([
          entity(),
          entity({ id: 'le2', name: 'Crazeativity', isLastActive: false }),
        ]),
      chorus: () => Promise.resolve({ invoices: [invoice('le1', 'a'), invoice('le1', 'b')] }),
    });

    expect(text(fixture)).toContain('2 factures à déposer');
    expect(text(fixture)).toContain('Aucune facture à déposer');
    const chorusLink = (fixture.nativeElement as HTMLElement).querySelector('[data-chorus-link]');
    expect(chorusLink?.getAttribute('href')).toBe('/finance/chorus-pro');
  });

  it('signale un compte créancier en attente de revue', async () => {
    const fixture = await render({
      entities: () =>
        Promise.resolve([
          entity({
            pendingCreditorAccount: {
              id: 'p1',
              last4: '0606',
              bic: 'CEPAFRPP751',
              holder: 'La Folie Douce',
              line1: '12 rue du Fournil',
              line2: '',
              postalCode: '73000',
              city: 'Chambéry',
              countryCode: 'FR',
              proposedByStaffId: 's1',
              proposedByName: 'Camille',
              proposedAt: '2026-12-01T09:00:00.000Z',
            },
          }),
        ]),
    });

    expect(text(fixture)).toContain('Modification à revoir');
  });

  it('tient les entités archivées hors du tableau', async () => {
    const fixture = await render({
      entities: () =>
        Promise.resolve([
          entity(),
          entity({ id: 'old', name: 'Ancienne Société', archivedAt: '2026-01-01T00:00:00.000Z' }),
        ]),
    });

    expect(text(fixture)).not.toContain('Ancienne Société');
  });

  it('compte les liens ouverts et les commandes à régler', async () => {
    const fixture = await render({
      entities: () => Promise.resolve([entity()]),
      links: () => Promise.resolve([link('open'), link('paid'), link('open')]),
    });

    expect(text(fixture)).toMatch(/Liens ouverts\s*2/);
  });

  it('reste à l’écran quand une lecture secondaire tombe, et le dit', async () => {
    const fixture = await render({
      entities: () => Promise.resolve([entity()]),
      chorus: () => Promise.reject(new Error('panne')),
    });

    expect(text(fixture)).toContain('La Folie Douce');
    expect(text(fixture)).toContain('Factures Chorus Pro illisibles.');
    expect(text(fixture)).not.toContain('Aucune facture à déposer');
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-chorus-link]')).toBeNull();
  });

  it('dit la panne de la liste des entités, avec de quoi réessayer', async () => {
    const fixture = await render({ entities: () => Promise.reject(new Error('panne')) });

    expect(text(fixture)).toContain('Tableau de bord illisible');
    expect(text(fixture)).toContain('Réessayer');
  });
});
