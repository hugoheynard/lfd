import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { SHIPPED } from '../__tests__/transfer-fixture';
import { TransferOutcomeCard } from './transfer-outcome-card';

describe('TransferOutcomeCard', () => {
  it('dit ce qui est entré, ce qui est perdu, et pourquoi', async () => {
    const fixture = TestBed.createComponent(TransferOutcomeCard);
    fixture.componentRef.setInput('transfer', {
      ...SHIPPED,
      status: 'received',
      lines: SHIPPED.lines.map((line) => {
        const lost = line.quantity - line.counted;
        return {
          ...line,
          received: line.counted,
          lost,
          lossReason: lost > 0 ? 'lost_in_transit' : null,
        };
      }),
    });
    await fixture.whenStable();
    const text = (fixture.nativeElement as HTMLElement).textContent;
    expect(text).toContain('6 pièces au stock, 1 pièce en moins');
    expect(text).toContain('Perdu en route');
  });
});
