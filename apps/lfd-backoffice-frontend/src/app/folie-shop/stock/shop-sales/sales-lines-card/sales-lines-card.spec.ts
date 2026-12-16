import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { SalesLinesCard } from './sales-lines-card';

describe('SalesLinesCard', () => {
  it('annonce l’écart à venir, et retire une ligne', async () => {
    const fixture = TestBed.createComponent(SalesLinesCard);
    fixture.componentRef.setInput('rows', []);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Aucune vente dans la liste');
    fixture.componentRef.setInput('rows', [
      { sku: 'FS-A', name: '—', quantity: 3, onHand: 2, beyond: 1 },
    ]);
    await fixture.whenStable();
    expect(root.querySelector('[data-beyond]')?.textContent).toContain('1 pièce de plus');
    const removed: string[] = [];
    fixture.componentInstance.removed.subscribe((sku) => removed.push(sku));
    root.querySelector<HTMLButtonElement>('[data-remove]')?.click();
    expect(removed).toEqual(['FS-A']);
  });
});
