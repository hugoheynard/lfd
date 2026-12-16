import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { AllocationRequestCard } from './allocation-request-card';

describe('AllocationRequestCard', () => {
  it('ajoute un article, remplace sa quantité, et montre les deux disponibles', async () => {
    const fixture = TestBed.createComponent(AllocationRequestCard);
    fixture.componentRef.setInput('sides', [{ sku: 'FS-A', warehouse: 12, web: 3 }]);
    fixture.componentRef.setInput('direction', 'allocate');
    fixture.componentRef.setInput('lines', []);
    await fixture.whenStable();
    const card = fixture.componentInstance;
    expect(card.canAdd()).toBe(false);
    card.sku.set('FS-A');
    card.quantity.set(0);
    expect(card.canAdd()).toBe(false);
    card.quantity.set(4);
    card.add();
    card.sku.set('FS-A');
    card.quantity.set(6);
    card.add();
    expect(card.lines()).toEqual([{ sku: 'FS-A', quantity: 6 }]);
    await fixture.whenStable();
    const row = (fixture.nativeElement as HTMLElement).querySelector('tbody tr')?.textContent;
    expect(row).toContain('12');
    expect(row).toContain('3');
    card.remove('FS-A');
    expect(card.lines()).toEqual([]);
  });
});
