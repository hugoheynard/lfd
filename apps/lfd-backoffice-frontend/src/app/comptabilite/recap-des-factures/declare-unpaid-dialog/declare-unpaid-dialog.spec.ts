import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { InvoiceRecapRowView, InvoiceUnpaidMotive } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { IssuedInvoicesService } from '../../issued-invoices.service';
import { DeclareUnpaidDialog } from './declare-unpaid-dialog';

const ROW: InvoiceRecapRowView = {
  invoiceId: 'a',
  number: 'FA-1',
  kind: 'invoice',
  clientName: 'Le Bistrot',
  legalName: 'Port SARL',
  issuedOn: '2026-10-01',
  periodLabel: null,
  totalTtcCents: 12_000,
  paymentMeans: 'sepa_debit',
  cycle: null,
  settlement: 'paid',
  unpaidReason: null,
  declarations: [],
  fileName: 'x.pdf',
  downloads: [],
  documentAvailable: true,
};

/** `failures` : combien de premiers envois le serveur refuse. */
async function open(failures = 0, touch = false) {
  const sent: { body: unknown; key: string }[] = [];
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: FoldPanelRef, useValue: { close } },
      {
        provide: IssuedInvoicesService,
        useValue: {
          declarePayment: (_id: string, body: unknown, key: string) => {
            sent.push({ body, key });
            return sent.length <= failures ? Promise.reject(new Error('panne')) : Promise.resolve();
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(DeclareUnpaidDialog);
  fixture.componentRef.setInput('data', { row: ROW, touch });
  await fixture.whenStable();
  const page = fixture.nativeElement as HTMLElement;
  const click = async (selector: string): Promise<void> => {
    page.querySelector<HTMLElement>(selector)?.click();
    await fixture.whenStable();
  };
  const choose = async (motive: InvoiceUnpaidMotive): Promise<void> => {
    fixture.debugElement
      .query(By.css('fold-listbox'))
      .triggerEventHandler('selectionChange', motive);
    await fixture.whenStable();
  };
  return { page, sent, close, click, choose };
}

describe('DeclareUnpaidDialog', () => {
  it('nomme la pièce et envoie le motif choisi, puis se ferme sur un succès', async () => {
    const d = await open();
    expect(d.page.textContent).toContain('Le Bistrot');
    await d.choose('delivery_dispute');
    await d.click('[data-declare-unpaid]');

    expect(d.sent.map(({ body }) => body)).toEqual([
      { state: 'unpaid', reason: 'delivery_dispute' },
    ]);
    expect(d.close).toHaveBeenCalledWith(true);
  });

  it('un refus reste à l’écran ; le réessai garde sa clé, un autre motif en prend une neuve', async () => {
    const d = await open(2);
    await d.click('[data-declare-unpaid]');
    expect(d.page.querySelector('[data-dialog-refusal]')).not.toBeNull();
    expect(d.close).not.toHaveBeenCalled();

    await d.click('[data-declare-unpaid]');
    await d.choose('other');
    await d.click('[data-declare-unpaid]');

    expect(d.sent[1]?.key).toBe(d.sent[0]?.key);
    expect(d.sent[2]?.key).not.toBe(d.sent[0]?.key);
    expect(d.close).toHaveBeenCalledWith(true);
  });

  it('au téléphone, les motifs sont quatre choix visibles', async () => {
    const d = await open(0, true);
    const cards = [...d.page.querySelectorAll<HTMLElement>('[role="radio"]')];
    expect(cards.map((card) => card.textContent.trim())).toEqual([
      'Rejet bancaire',
      'Client injoignable',
      'Litige sur la livraison',
      'Autre',
    ]);
    cards[1]?.click();
    await d.click('[data-declare-unpaid]');
    expect(d.sent[0]?.body).toEqual({ state: 'unpaid', reason: 'client_unreachable' });
  });
});
