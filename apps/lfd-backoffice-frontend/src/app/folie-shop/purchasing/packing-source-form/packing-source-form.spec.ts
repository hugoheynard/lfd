import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { PackingSourceForm } from './packing-source-form';

function render(sheets: readonly string[], lines: readonly number[]): HTMLElement {
  const fixture = TestBed.createComponent(PackingSourceForm);
  fixture.componentRef.setInput('sheets', sheets);
  fixture.componentRef.setInput(
    'headerChoices',
    lines.map((line) => ({ line, text: 'CTN · SKU' })),
  );
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('PackingSourceForm', () => {
  it('propose la feuille et la ligne quand il y a à choisir', () => {
    const root = render(['Adresse', 'Cartons'], [1, 4]);
    expect(root.querySelector('[data-sheet]')).not.toBeNull();
    expect(root.querySelector('[data-header-line]')).not.toBeNull();
  });

  it('ne demande rien d’un CSV qui commence par ses en-têtes', () => {
    const root = render([], [1]);
    expect(root.querySelector('fold-listbox')).toBeNull();
  });
});
