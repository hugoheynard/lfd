import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { BinMoveListCard } from './bin-move-list-card';

const LINE = {
  sku: 'FS-A',
  from: { id: 'bin_g', code: 'GENERAL' },
  to: { id: 'bin_a', code: 'A-03-2' },
  quantity: 3,
};

describe('BinMoveListCard', () => {
  it('vide, ne propose pas de ranger ; garnie, dit combien, et retire une ligne', async () => {
    const fixture = TestBed.createComponent(BinMoveListCard);
    fixture.componentRef.setInput('lines', []);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-confirm]')).toBeNull();
    fixture.componentRef.setInput('lines', [LINE]);
    await fixture.whenStable();
    expect(root.querySelector('[data-confirm]')?.textContent).toContain('Ranger 3 pièces');
    const removed: unknown[] = [];
    fixture.componentInstance.removed.subscribe((line) => removed.push(line));
    root.querySelector<HTMLButtonElement>('[data-remove]')?.click();
    expect(removed).toEqual([LINE]);
  });
});
