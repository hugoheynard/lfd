import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { describe, expect, it } from 'vitest';

import type { ManualInvoiceArticleView } from '@lfd/backoffice-contracts';

import { blankLine, type DraftLine } from '../manual-invoice-draft';
import { ManualInvoiceLine } from './manual-invoice-line';

/** Un article choisi pré-remplit la ligne ; chaque frappe rend la ligne entière. */

const ARTICLE: ManualInvoiceArticleView = {
  id: 'a1',
  code: 'PF-BRI',
  label: 'Brioche',
  unitCode: 'KGM',
  defaultUnitPriceMillicents: 213_456,
  vatRatePercent: 5.5,
  activityId: 'act',
  archivedAt: null,
};

async function render(articles: readonly ManualInvoiceArticleView[]): Promise<{
  fixture: ReturnType<typeof TestBed.createComponent<ManualInvoiceLine>>;
  emitted: DraftLine[];
  removed: number[];
}> {
  TestBed.configureTestingModule({ imports: [ManualInvoiceLine] });
  const fixture = TestBed.createComponent(ManualInvoiceLine);
  fixture.componentRef.setInput('line', blankLine('l1'));
  fixture.componentRef.setInput('name', 'Ligne 1');
  fixture.componentRef.setInput('articles', articles);
  fixture.componentRef.setInput('rates', [5.5, 20]);
  const emitted: DraftLine[] = [];
  const removed: number[] = [];
  fixture.componentInstance.lineChange.subscribe((line) => emitted.push(line));
  fixture.componentInstance.removed.subscribe(() => removed.push(1));
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, emitted, removed };
}

describe('ManualInvoiceLine', () => {
  it('pré-remplit la ligne depuis l’article choisi', async () => {
    const { fixture, emitted } = await render([ARTICLE]);
    fixture.debugElement.query(By.css('fold-combobox')).triggerEventHandler('valueChange', 'a1');
    expect(emitted.at(-1)).toMatchObject({
      articleId: 'a1',
      label: 'Brioche',
      unitCode: 'KGM',
      unitPrice: '2,13456',
      vatRate: 5.5,
    });
  });

  it('n’offre pas d’article quand l’activité n’en a pas, et rend chaque frappe', async () => {
    const { fixture, emitted, removed } = await render([]);
    expect(fixture.debugElement.query(By.css('fold-combobox'))).toBeNull();
    fixture.debugElement
      .queryAll(By.css('fold-input'))[0]
      ?.triggerEventHandler('valueChange', 'Café');
    expect(emitted.at(-1)?.label).toBe('Café');
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('button[aria-label="Retirer Ligne 1"]')
      ?.click();
    expect(removed).toHaveLength(1);
  });
});
