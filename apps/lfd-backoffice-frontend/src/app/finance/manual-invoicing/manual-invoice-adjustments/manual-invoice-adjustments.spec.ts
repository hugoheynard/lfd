import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { describe, expect, it } from 'vitest';

import type { DraftDiscount, DraftFee } from '../manual-invoice-draft';
import { ManualInvoiceAdjustments } from './manual-invoice-adjustments';

/**
 * Un frais s'ajoute vierge, se modifie et se retire par sa clé ; sa TVA
 * propose le prorata puis les taux de l'activité ; quitter la remise efface
 * sa valeur.
 */

async function render(fees: readonly DraftFee[] = []) {
  TestBed.configureTestingModule({ imports: [ManualInvoiceAdjustments] });
  const fixture = TestBed.createComponent(ManualInvoiceAdjustments);
  fixture.componentRef.setInput('fees', fees);
  fixture.componentRef.setInput('rates', [5.5, 20]);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

const host = (fixture: { nativeElement: unknown }): HTMLElement =>
  fixture.nativeElement as HTMLElement;

describe('ManualInvoiceAdjustments', () => {
  it('ajoute un frais vierge, puis le retire', async () => {
    const fixture = await render();
    host(fixture).querySelector<HTMLButtonElement>('[data-fee-add]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.componentInstance.fees()).toEqual([
      { key: 'fee-1', label: '', amount: '', vatRate: null },
    ]);

    host(fixture).querySelector<HTMLButtonElement>('[data-fee-remove]')?.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.fees()).toEqual([]);
  });

  it('propose le prorata puis les taux de l’activité, et modifie le seul frais visé', async () => {
    const fixture = await render([
      { key: 'a', label: 'Location', amount: '10', vatRate: null },
      { key: 'b', label: 'Transport', amount: '5', vatRate: 20 },
    ]);
    const listboxes = fixture.debugElement.queryAll(By.css('[data-fee] fold-listbox'));
    const options = (
      listboxes[0]?.componentInstance as { options: () => readonly { value: unknown }[] }
    ).options();
    expect(options.map((option) => option.value)).toEqual(['prorata', 5.5, 20]);

    listboxes[0]?.triggerEventHandler('selectionChange', 'prorata');
    expect(fixture.componentInstance.fees()).toEqual([
      { key: 'a', label: 'Location', amount: '10', vatRate: 'prorata' },
      { key: 'b', label: 'Transport', amount: '5', vatRate: 20 },
    ]);
  });

  it('efface la valeur de la remise quand on la retire', async () => {
    const fixture = await render();
    const discount: DraftDiscount = { kind: 'percent', value: '5' };
    fixture.componentRef.setInput('documentDiscount', discount);
    await fixture.whenStable();
    fixture.detectChanges();
    fixture.debugElement
      .query(By.css('fold-listbox'))
      .triggerEventHandler('selectionChange', 'none');
    expect(fixture.componentInstance.documentDiscount()).toEqual({ kind: 'none', value: '' });
  });
});
