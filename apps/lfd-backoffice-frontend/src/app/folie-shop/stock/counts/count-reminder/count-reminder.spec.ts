import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { CountReminder } from './count-reminder';

describe('CountReminder', () => {
  it('rappelle les ventes et les pertes, avant le geste qui vient', async () => {
    const fixture = TestBed.createComponent(CountReminder);
    fixture.componentRef.setInput('before', 'finir');
    await fixture.whenStable();
    const text = (fixture.nativeElement as HTMLElement).textContent;
    expect(text).toContain('Avant de finir');
    expect(text).toContain('retirées deux fois');
  });
});
