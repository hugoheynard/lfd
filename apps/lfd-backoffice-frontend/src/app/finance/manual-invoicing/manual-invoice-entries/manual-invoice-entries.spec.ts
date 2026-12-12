import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { describe, expect, it } from 'vitest';

import { blankLine, type DraftEntry } from '../manual-invoice-draft';
import { ManualInvoiceEntries } from './manual-invoice-entries';

/** Ajouter une ligne, un groupe, une ligne dans un groupe ; les lignes sont numérotées à la suite. */

async function render(entries: readonly DraftEntry[]) {
  TestBed.configureTestingModule({ imports: [ManualInvoiceEntries] });
  const fixture = TestBed.createComponent(ManualInvoiceEntries);
  fixture.componentRef.setInput('entries', entries);
  fixture.componentRef.setInput('rates', [20]);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

describe('ManualInvoiceEntries', () => {
  it('ajoute une ligne puis un groupe d’une ligne', async () => {
    const fixture = await render([{ kind: 'line', line: blankLine('l1') }]);
    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[data-add-line]')?.click();
    host.querySelector<HTMLButtonElement>('[data-add-group]')?.click();
    const entries = fixture.componentInstance.entries();

    expect(entries.map((entry) => entry.kind)).toEqual(['line', 'line', 'group']);
    const group = entries[2];
    expect(group?.kind === 'group' && group.group.lines).toHaveLength(1);
  });

  it('numérote les lignes d’un groupe à la suite des lignes seules', async () => {
    const fixture = await render([
      { kind: 'line', line: blankLine('l1') },
      {
        kind: 'group',
        group: {
          key: 'g',
          heading: 'Buffet',
          lines: [blankLine('l2'), blankLine('l3')],
          discount: { kind: 'none', value: '' },
        },
      },
    ]);
    const names = fixture.debugElement
      .queryAll(By.css('app-manual-invoice-line'))
      .map((line) => (line.componentInstance as { name: () => string }).name());
    expect(names).toEqual(['Ligne 1', 'Ligne 2', 'Ligne 3']);
  });
});
