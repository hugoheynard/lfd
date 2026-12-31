import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it } from 'vitest';

import type {
  IssueManualInvoicePayload,
  ManualInvoiceCalculationView,
  ManualOnAccountTermsView,
  PreviewManualInvoicePayload,
  StaffPermission,
} from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../../auth/permissions.store';
import { LegalEntityRecordsService } from '../../../comptabilite/legal-entity-records.service';
import { AdminCompaniesService } from '../../../comptes-clients/admin-companies.service';
import { NotifyService } from '../../../notify.service';
import { blankLine, type DraftEntry } from '../manual-invoice-draft';
import { blankNewBuyer, type BuyerDraft } from '../manual-invoice-issue';
import { ManualInvoicesService } from '../manual-invoices.service';
import { ManualQuotesService } from '../manual-quotes.service';
import { ManualInvoicingReferencesService } from '../manual-invoicing-references.service';
import { CALCULATION } from '../manual-invoicing.testing';
import { NewManualInvoicePage, PREVIEW_DELAY_MS } from './new-manual-invoice-page';

/**
 * Les totaux viennent de l'aperçu serveur, demandé après un délai ; son refus
 * s'affiche tel quel ; « Émettre » passe par la confirmation, une clé
 * d'intention, puis ouvre le détail.
 */

class FakeApi {
  previews: PreviewManualInvoicePayload[] = [];
  issued: { payload: IssueManualInvoicePayload; key: string }[] = [];
  previewAnswer: () => Promise<ManualInvoiceCalculationView> = () => Promise.resolve(CALCULATION);

  preview(payload: PreviewManualInvoicePayload): Promise<ManualInvoiceCalculationView> {
    this.previews.push(payload);
    return this.previewAnswer();
  }

  accountRefusal: string | null = null;
  onAccountTerms(): Promise<ManualOnAccountTermsView> {
    return Promise.resolve({
      means: 'sepa_debit',
      collectionDay: null,
      refusal: this.accountRefusal,
    });
  }

  issue(payload: IssueManualInvoicePayload, key: string): Promise<string> {
    this.issued.push({ payload, key });
    return Promise.resolve('inv9');
  }
}

const ACTIVITIES = {
  activities: [
    {
      id: 'act',
      name: 'BTOB - ventes PF',
      accounts: [{ ratePercent: 5.5, effectiveFrom: '2000-01-01', account: '701100' }],
    },
  ],
};

async function render(
  api: FakeApi,
  entities: () => Promise<unknown> = () =>
    Promise.resolve([{ id: 'le1', name: 'LFC SAS', archivedAt: null }]),
  quote?: { readonly id: string; readonly detail: unknown },
): Promise<ComponentFixture<NewManualInvoicePage>> {
  const granted: readonly StaffPermission[] = ['manual_invoices:write', 'company_finance:read'];
  TestBed.configureTestingModule({
    imports: [NewManualInvoicePage],
    providers: [
      provideRouter([]),
      { provide: ManualInvoicesService, useValue: api },
      {
        provide: ManualInvoicingReferencesService,
        useValue: {
          activities: () => Promise.resolve(ACTIVITIES),
          articles: () => Promise.resolve({ articles: [] }),
          settings: () =>
            Promise.resolve({
              legalEntityId: 'le1',
              paymentDueDays: 30,
              defaultPaymentChoice: 'transfer',
              quoteValidityDays: 30,
              sundryCustomersLedgerCode: null,
            }),
        },
      },
      { provide: LegalEntityRecordsService, useValue: { list: entities } },
      { provide: AdminCompaniesService, useValue: { list: () => Promise.resolve([]) } },
      { provide: ManualQuotesService, useValue: { one: () => Promise.resolve(quote?.detail) } },
      { provide: NotifyService, useValue: { success: () => undefined } },
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
    ],
  });
  const fixture = TestBed.createComponent(NewManualInvoicePage);
  if (quote !== undefined) {
    fixture.componentRef.setInput('mode', 'quote');
    fixture.componentRef.setInput('id', quote.id);
  }
  await settle(fixture);
  return fixture;
}

async function settle(fixture: ComponentFixture<NewManualInvoicePage>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  // Les lectures doublées se résolvent en micro-tâches que la stabilité ne suit pas.
  await new Promise((resolve) => setTimeout(resolve));
  fixture.detectChanges();
}

async function afterPreview(fixture: ComponentFixture<NewManualInvoicePage>): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, PREVIEW_DELAY_MS + 50));
  await settle(fixture);
}

const host = (fixture: ComponentFixture<NewManualInvoicePage>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

async function fill(fixture: ComponentFixture<NewManualInvoicePage>): Promise<void> {
  const buyer: BuyerDraft = {
    mode: 'one_off_new',
    companyId: null,
    oneOffBuyerId: null,
    newBuyer: { ...blankNewBuyer('person'), name: 'Jeanne Martin', address: '1 rue du Lac' },
  };
  fixture.debugElement
    .query(By.css('app-manual-invoice-buyer'))
    .triggerEventHandler('buyerChange', buyer);
  const entries: DraftEntry[] = [
    {
      kind: 'line',
      line: { ...blankLine('l1'), label: 'Brioche', quantity: '2', unitPrice: '3,5', vatRate: 5.5 },
    },
  ];
  fixture.debugElement
    .query(By.css('app-manual-invoice-entries'))
    .triggerEventHandler('entriesChange', entries);
  await settle(fixture);
}

describe('NewManualInvoicePage', () => {
  it('dit ce qui manque avant de demander un aperçu', async () => {
    const api = new FakeApi();
    const fixture = await render(api);
    await afterPreview(fixture);
    expect(host(fixture).querySelector('[data-preview-incomplete]')?.textContent).toContain(
      'Ligne 1',
    );
    expect(api.previews).toEqual([]);
  });

  it('montre les totaux du serveur, puis émet par intention et ouvre le détail', async () => {
    const api = new FakeApi();
    const fixture = await render(api);
    const navigated: unknown[] = [];
    TestBed.inject(Router).navigate = (commands: readonly unknown[]) => {
      navigated.push(commands);
      return Promise.resolve(true);
    };
    await fill(fixture);
    await afterPreview(fixture);

    expect(api.previews.at(-1)).toMatchObject({
      entries: [
        { kind: 'line', line: { quantityThousandths: 2000, unitPriceMillicents: 350_000 } },
      ],
    });
    expect(api.previews.at(-1)).not.toHaveProperty('activityId');
    expect(host(fixture).querySelector('[data-calculation-ttc]')?.textContent).toContain('17,57');

    fixture.debugElement.query(By.css('fold-inline-confirm')).triggerEventHandler('confirmed');
    await settle(fixture);

    expect(api.issued).toHaveLength(1);
    expect(api.issued[0]?.payload).toMatchObject({
      legalEntityId: 'le1',
      payment: { choice: 'transfer' },
      buyer: { kind: 'one_off', buyer: { kind: 'person', name: 'Jeanne Martin' } },
    });
    expect(api.issued[0]?.key).not.toBe('');
    expect(navigated).toEqual([['/finance/factures-libres', 'inv9']]);
  });

  it('affiche le refus de l’aperçu tel que le serveur le dit', async () => {
    const api = new FakeApi();
    api.previewAnswer = () =>
      Promise.reject(
        new HttpErrorResponse({
          status: 409,
          error: { message: 'La remise du groupe « Buffet » rendrait le groupe négatif.' },
        }),
      );
    const fixture = await render(api);
    await fill(fixture);
    await afterPreview(fixture);

    expect(host(fixture).querySelector('[data-preview-refused]')?.textContent).toContain(
      'rendrait le groupe négatif',
    );
    expect(host(fixture).querySelector<HTMLButtonElement>('[data-issue]')?.disabled).toBe(true);
  });

  /** Décidé par Hugo le 2026-12-29 : rester hors de l'export et des prélèvements est un choix. */
  it('tient la pièce hors circuits, et n’y propose plus « au compte »', async () => {
    const api = new FakeApi();
    const fixture = await render(api);
    await fill(fixture);
    fixture.debugElement
      .query(By.css('app-manual-invoice-buyer'))
      .triggerEventHandler('buyerChange', {
        mode: 'company',
        companyId: 'c1',
        oneOffBuyerId: null,
        newBuyer: blankNewBuyer('business'),
      });
    await settle(fixture);
    const settlement = fixture.debugElement.query(By.css('app-manual-invoice-settlement'))
      .componentInstance as { onAccount: () => boolean };
    expect(settlement.onAccount()).toBe(true);

    fixture.debugElement
      .query(By.css('[data-ledger-choice]'))
      .triggerEventHandler('valueChange', 'outside-ledger');
    await afterPreview(fixture);

    expect(settlement.onAccount()).toBe(false);
    expect(api.previews.at(-1)).toMatchObject({ activityId: 'outside-ledger' });
  });

  /** Demandé par Hugo le 2026-12-29 : passer de l'un à l'autre sans rien ressaisir. */
  it('bascule de la facture au devis en gardant la saisie', async () => {
    const api = new FakeApi();
    const fixture = await render(api);
    await fill(fixture);
    await afterPreview(fixture);
    expect(host(fixture).querySelector('[data-issue]')).not.toBeNull();

    fixture.debugElement
      .query(By.css('[data-kind-switch]'))
      .triggerEventHandler('valueChange', 'quote');
    await settle(fixture);

    expect(host(fixture).querySelector('[data-issue]')).toBeNull();
    // Le choix comptable se fait en transformant le devis en facture.
    expect(host(fixture).querySelector('[data-ledger-choice]')).toBeNull();
    expect(host(fixture).querySelector<HTMLButtonElement>('[data-quote-save]')?.disabled).toBe(
      false,
    );
    expect(host(fixture).querySelector('[data-calculation-ttc]')?.textContent).toContain('17,57');
    expect(host(fixture).textContent).toContain('Nouveau devis');
  });

  it('propose de réessayer quand les listes sont illisibles', async () => {
    const fixture = await render(new FakeApi(), () =>
      Promise.reject(new HttpErrorResponse({ status: 500 })),
    );
    expect(host(fixture).textContent).toContain("Impossible d'ouvrir la saisie");
  });

  /**
   * Régression : en modifiant un brouillon de devis à acheteur ponctuel, la
   * liste « Déjà facturé, sans compte » ne montrait son nom qu'après une recherche.
   */
  it('nomme d’emblée l’acheteur ponctuel du brouillon rouvert', async () => {
    const fixture = await render(new FakeApi(), undefined, {
      id: 'q1',
      detail: {
        buyerId: 'ob1',
        buyerName: 'Jeanne Martin',
        buyerKind: 'one_off_person',
        payload: {
          legalEntityId: 'le1',
          activityId: 'act',
          buyer: { kind: 'one_off_existing', oneOffBuyerId: 'ob1' },
          entries: [],
          payment: { choice: 'transfer' },
          deliveredOn: '2026-12-01',
          validUntil: '2026-12-31',
        },
      },
    });
    const buyer = fixture.debugElement.query(By.css('app-manual-invoice-buyer'));
    expect((buyer.componentInstance as { knownOneOff: () => unknown }).knownOneOff()).toEqual({
      id: 'ob1',
      name: 'Jeanne Martin',
      kind: 'person',
    });
    expect(host(fixture).textContent).toContain('Jeanne Martin · particulier');
    expect(host(fixture).querySelector('[data-kind-switch]')).toBeNull();
  });

  /** Régression : la carte « Au compte » restait choisie, et c'est un virement qui partait. */
  it('« au compte » refusé : l’émission attend un autre moyen, jamais un virement caché', async () => {
    const api = new FakeApi();
    api.accountRefusal = 'Aucun mandat.';
    const fixture = await render(api);
    await fill(fixture);
    const buyer: BuyerDraft = {
      mode: 'company',
      companyId: 'c1',
      oneOffBuyerId: null,
      newBuyer: blankNewBuyer('business'),
    };
    fixture.debugElement
      .query(By.css('app-manual-invoice-buyer'))
      .triggerEventHandler('buyerChange', buyer);
    await settle(fixture);
    fixture.debugElement
      .query(By.css('app-manual-invoice-settlement'))
      .triggerEventHandler('paymentChoiceChange', 'on_account');
    await afterPreview(fixture);

    const emit = host(fixture).querySelector<HTMLButtonElement>('[data-issue]');
    expect(emit?.disabled).toBe(true);
    expect(host(fixture).textContent).toContain('choisissez un autre moyen de paiement');
    expect(api.issued).toEqual([]);
  });
});
