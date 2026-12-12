import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import type { CreditManualInvoicePayload } from '@lfd/backoffice-contracts';

import { NotifyService } from '../../../notify.service';
import { ManualInvoicesService } from '../manual-invoices.service';
import { CreditNotePanel } from './credit-note-panel';

/**
 * Le motif est obligatoire ; « tout le reste » part en `total: true`, un
 * montant en centimes entiers ; un refus du serveur reste dans le panneau,
 * mot pour mot, et le panneau reste ouvert.
 */

class FakeApi {
  calls: { id: string; payload: CreditManualInvoicePayload; key: string }[] = [];
  refuse: unknown = null;

  credit(id: string, payload: CreditManualInvoicePayload, key: string): Promise<string> {
    if (this.refuse !== null) {
      return Promise.reject(this.refuse);
    }
    this.calls.push({ id, payload, key });
    return Promise.resolve('cn1');
  }
}

async function render(
  api: FakeApi,
): Promise<{ fixture: ComponentFixture<CreditNotePanel>; closed: (boolean | undefined)[] }> {
  const closed: (boolean | undefined)[] = [];
  TestBed.configureTestingModule({
    imports: [CreditNotePanel],
    providers: [
      { provide: ManualInvoicesService, useValue: api },
      { provide: NotifyService, useValue: { success: () => undefined } },
      { provide: FoldPanelRef, useValue: new FoldPanelRef<boolean>(1, (r) => closed.push(r)) },
    ],
  });
  const fixture = TestBed.createComponent(CreditNotePanel);
  fixture.componentRef.setInput('data', {
    invoiceId: 'inv1',
    number: 'FA-LFC-2026-0042',
    remainingCreditableCents: 12_000,
  });
  await settle(fixture);
  return { fixture, closed };
}

async function settle(fixture: ComponentFixture<CreditNotePanel>): Promise<void> {
  await fixture.whenStable();
  fixture.detectChanges();
}

function submit(fixture: ComponentFixture<CreditNotePanel>): HTMLButtonElement {
  const found = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
    '[data-credit-submit]',
  );
  if (found === null) {
    throw new Error('bouton introuvable');
  }
  return found;
}

describe('CreditNotePanel', () => {
  it('n’émet rien sans motif', async () => {
    const { fixture } = await render(new FakeApi());
    expect(submit(fixture).disabled).toBe(true);
  });

  it('émet l’avoir total avec son motif, puis ferme sur vrai', async () => {
    const api = new FakeApi();
    const { fixture, closed } = await render(api);
    fixture.debugElement
      .query(By.css('fold-textarea'))
      .triggerEventHandler('valueChange', 'Erreur de quantité');
    await settle(fixture);
    submit(fixture).click();
    await settle(fixture);

    expect(api.calls).toHaveLength(1);
    expect(api.calls[0]?.id).toBe('inv1');
    expect(api.calls[0]?.payload).toEqual({ total: true, reason: 'Erreur de quantité' });
    expect(closed).toEqual([true]);
  });

  it('part un montant en centimes entiers', async () => {
    const api = new FakeApi();
    const { fixture } = await render(api);
    fixture.debugElement
      .query(By.css('fold-view-toggle'))
      .triggerEventHandler('valueChange', 'amount');
    await settle(fixture);
    fixture.debugElement.query(By.css('fold-input')).triggerEventHandler('valueChange', '45,50');
    fixture.debugElement.query(By.css('fold-textarea')).triggerEventHandler('valueChange', 'Geste');
    await settle(fixture);
    submit(fixture).click();
    await settle(fixture);

    expect(api.calls[0]?.payload).toEqual({ amountCents: 4550, reason: 'Geste' });
  });

  it('affiche le refus du serveur et reste ouvert', async () => {
    const api = new FakeApi();
    api.refuse = new HttpErrorResponse({
      status: 409,
      error: { message: 'Le montant dépasse ce qui reste à avoir (120,00 €).' },
    });
    const { fixture, closed } = await render(api);
    fixture.debugElement.query(By.css('fold-textarea')).triggerEventHandler('valueChange', 'Motif');
    await settle(fixture);
    submit(fixture).click();
    await settle(fixture);

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-credit-error]')?.textContent,
    ).toContain('Le montant dépasse ce qui reste à avoir (120,00 €).');
    expect(closed).toEqual([]);
  });
});
