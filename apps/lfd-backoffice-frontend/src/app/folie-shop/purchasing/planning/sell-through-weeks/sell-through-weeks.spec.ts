import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { SOLD } from '../__tests__/planning-fixture';
import { SellThroughWeeks } from './sell-through-weeks';

describe('SellThroughWeeks', () => {
  it('montre toutes les tailles, puis la seule choisie', async () => {
    const fixture = TestBed.createComponent(SellThroughWeeks);
    fixture.componentRef.setInput('product', SOLD);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const weeks = () => root.querySelectorAll('fold-data-table')[1]?.textContent ?? '';
    expect(weeks()).toContain('46,3');
    fixture.componentInstance.size.set('M');
    await fixture.whenStable();
    expect(weeks()).toContain('112');
    expect(weeks()).not.toContain('46,3');
  });
});
