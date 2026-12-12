import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import type { ManualInvoiceDetailView } from '@lfd/backoffice-contracts';

import { NotifyService } from '../../../notify.service';
import { detail } from '../manual-invoicing.testing';
import { ManualInvoicesService } from '../manual-invoices.service';
import { ManualInvoiceNotice } from './manual-invoice-notice';

/**
 * L'état de l'e-mail se dit ; « Envoyer la facture » part par intention sur
 * une facture retenue, reste désactivé sans adresse avec la phrase qui dit de
 * remettre le PDF, et affiche le refus du serveur.
 */

class FakeApi {
  readonly sent: { invoiceId: string; intentKey: string }[] = [];
  refuse: (() => unknown) | null = null;
  sendNotice(invoiceId: string, intentKey: string): Promise<void> {
    if (this.refuse !== null) {
      return Promise.reject(this.refuse());
    }
    this.sent.push({ invoiceId, intentKey });
    return Promise.resolve();
  }
}

async function render(
  api: FakeApi,
  invoice: ManualInvoiceDetailView,
  canSend = true,
): Promise<ComponentFixture<ManualInvoiceNotice>> {
  TestBed.configureTestingModule({
    imports: [ManualInvoiceNotice],
    providers: [
      { provide: ManualInvoicesService, useValue: api },
      { provide: NotifyService, useValue: { success: () => undefined } },
    ],
  });
  const fixture = TestBed.createComponent(ManualInvoiceNotice);
  fixture.componentRef.setInput('piece', invoice);
  fixture.componentRef.setInput('buyerKind', invoice.buyerKind);
  fixture.componentRef.setInput('notice', invoice.notice);
  fixture.componentRef.setInput('canSend', canSend);
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture;
}

const host = (fixture: ComponentFixture<ManualInvoiceNotice>): HTMLElement =>
  fixture.nativeElement as HTMLElement;
const button = (fixture: ComponentFixture<ManualInvoiceNotice>): HTMLButtonElement | null =>
  host(fixture).querySelector<HTMLButtonElement>('[data-notice-send]');

describe('ManualInvoiceNotice', () => {
  it('retenue : dit à qui elle partira, et l’envoie par intention', async () => {
    const api = new FakeApi();
    const fixture = await render(api, detail());
    let reloaded = 0;
    fixture.componentInstance.sent.subscribe(() => (reloaded += 1));

    expect(host(fixture).textContent).toContain('Retenu');
    expect(host(fixture).textContent).toContain('jeanne@martin.test');
    button(fixture)?.click();
    await fixture.whenStable();

    expect(api.sent).toEqual([{ invoiceId: 'inv1', intentKey: expect.any(String) as string }]);
    expect(reloaded).toBe(1);
  });

  it('envoyée : la date et les destinataires, sans bouton', async () => {
    const fixture = await render(
      new FakeApi(),
      detail({
        notice: {
          state: 'sent',
          sentAt: '2026-12-12T09:05:00.000Z',
          recipients: ['jeanne@martin.test'],
        },
      }),
    );
    expect(host(fixture).querySelector('[data-notice-state]')?.textContent).toContain(
      'Envoyée le 12 décembre 2026',
    );
    expect(button(fixture)).toBeNull();
  });

  it('sans adresse : le bouton est désactivé, et la carte dit de télécharger le PDF', async () => {
    const fixture = await render(
      new FakeApi(),
      detail({ notice: { state: 'no_recipient', sentAt: null, recipients: [] } }),
    );
    expect(button(fixture)?.disabled).toBe(true);
    expect(host(fixture).querySelector('[data-notice-unreachable]')?.textContent).toContain(
      'Pas d’adresse e-mail : télécharger le PDF',
    );
  });

  it('un avoir retenu s’envoie sous « Envoyer l’avoir »', async () => {
    const api = new FakeApi();
    TestBed.configureTestingModule({
      imports: [ManualInvoiceNotice],
      providers: [
        { provide: ManualInvoicesService, useValue: api },
        { provide: NotifyService, useValue: { success: () => undefined } },
      ],
    });
    const fixture = TestBed.createComponent(ManualInvoiceNotice);
    fixture.componentRef.setInput('piece', { id: 'cn1', number: 'AV-LFC-2026-0001' });
    fixture.componentRef.setInput('kind', 'credit_note');
    fixture.componentRef.setInput('buyerKind', 'one_off_person');
    fixture.componentRef.setInput('notice', detail().notice);
    fixture.componentRef.setInput('canSend', true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(button(fixture)?.textContent).toContain('Envoyer l’avoir');
    button(fixture)?.click();
    await fixture.whenStable();
    expect(api.sent.map((sent) => sent.invoiceId)).toEqual(['cn1']);
  });

  it('sans le droit d’écrire, aucun bouton', async () => {
    const fixture = await render(new FakeApi(), detail(), false);
    expect(button(fixture)).toBeNull();
  });

  it('affiche le refus du serveur', async () => {
    const api = new FakeApi();
    api.refuse = () =>
      new HttpErrorResponse({
        status: 409,
        error: { message: 'La facture FA-LFC-2026-0042 n’attend pas d’être envoyée.' },
      });
    const fixture = await render(api, detail());
    button(fixture)?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host(fixture).querySelector('[data-notice-error]')?.textContent).toContain(
      'n’attend pas d’être envoyée',
    );
  });
});
