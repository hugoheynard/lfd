import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { describe, expect, it } from 'vitest';

import type {
  ManualInvoiceSettingsPayload,
  ManualInvoiceSettingsView,
} from '@lfd/backoffice-contracts';

import { ManualInvoicingReferencesService } from '../../../../finance/manual-invoicing/manual-invoicing-references.service';
import { NotifyService } from '../../../../notify.service';
import { ManualInvoiceSettingsCard } from './manual-invoice-settings-card';

/**
 * Les réglages se lisent, s'écrivent seulement s'ils ont changé, et un code
 * vide part en `null` ; un refus du serveur s'affiche ; sans droit, rien ne part.
 */

const SETTINGS: ManualInvoiceSettingsView = {
  legalEntityId: 'le1',
  paymentDueDays: 30,
  defaultPaymentChoice: 'transfer',
  quoteValidityDays: 30,
  sundryCustomersLedgerCode: 'CDIVERS',
  noticeSending: 'manual',
  directDebitOpen: false,
};

class FakeApi {
  saved: ManualInvoiceSettingsPayload[] = [];
  read: () => Promise<ManualInvoiceSettingsView> = () => Promise.resolve(SETTINGS);
  refuse: (() => unknown) | null = null;

  settings(): Promise<ManualInvoiceSettingsView> {
    return this.read();
  }

  saveSettings(_id: string, payload: ManualInvoiceSettingsPayload): Promise<void> {
    if (this.refuse !== null) {
      return Promise.reject(this.refuse());
    }
    this.saved.push(payload);
    return Promise.resolve();
  }
}

async function render(api: FakeApi, canWrite: boolean) {
  TestBed.configureTestingModule({
    imports: [ManualInvoiceSettingsCard],
    providers: [
      { provide: ManualInvoicingReferencesService, useValue: api },
      { provide: NotifyService, useValue: { success: () => undefined } },
    ],
  });
  const fixture = TestBed.createComponent(ManualInvoiceSettingsCard);
  fixture.componentRef.setInput('legalEntityId', 'le1');
  fixture.componentRef.setInput('canWrite', canWrite);
  await settle(fixture);
  return fixture;
}

async function settle(fixture: ComponentFixture<ManualInvoiceSettingsCard>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve));
  fixture.detectChanges();
}

const save = (fixture: ComponentFixture<ManualInvoiceSettingsCard>): HTMLButtonElement | null =>
  (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-settings-save]');

describe('ManualInvoiceSettingsCard', () => {
  it('n’envoie rien tant que rien n’a changé, puis le code vide en null', async () => {
    const api = new FakeApi();
    const fixture = await render(api, true);
    expect(save(fixture)?.disabled).toBe(true);
    fixture.debugElement.query(By.css('fold-input')).triggerEventHandler('valueChange', '  ');
    await settle(fixture);
    save(fixture)?.click();
    await settle(fixture);

    expect(api.saved).toEqual([
      {
        paymentDueDays: 30,
        defaultPaymentChoice: 'transfer',
        quoteValidityDays: 30,
        sundryCustomersLedgerCode: null,
        noticeSending: 'manual',
        directDebitOpen: false,
      },
    ]);
  });

  it('règle l’envoi des factures libres sur automatique', async () => {
    const api = new FakeApi();
    const fixture = await render(api, true);
    fixture.debugElement
      .query(By.css('[data-settings-notice-sending]'))
      .triggerEventHandler('valueChange', 'automatic');
    await settle(fixture);
    save(fixture)?.click();
    await settle(fixture);

    expect(api.saved).toEqual([expect.objectContaining({ noticeSending: 'automatic' })]);
  });

  it('affiche le refus du serveur', async () => {
    const api = new FakeApi();
    api.refuse = () =>
      new HttpErrorResponse({
        status: 400,
        error: { message: 'Un code comptable commence par C.' },
      });
    const fixture = await render(api, true);
    fixture.debugElement.query(By.css('fold-input')).triggerEventHandler('valueChange', 'DIVERS');
    await settle(fixture);
    save(fixture)?.click();
    await settle(fixture);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-settings-error]')?.textContent,
    ).toContain('Un code comptable commence par C.');
  });

  it('se lit sans bouton sans le droit d’écrire, et dit un échec de lecture', async () => {
    const fixture = await render(new FakeApi(), false);
    expect(save(fixture)).toBeNull();

    TestBed.resetTestingModule();
    const broken = new FakeApi();
    broken.read = () => Promise.reject(new HttpErrorResponse({ status: 500 }));
    const second = await render(broken, true);
    expect((second.nativeElement as HTMLElement).textContent).toContain(
      'Les réglages de la facture libre sont illisibles.',
    );
  });
});
