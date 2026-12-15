import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { deskDouble } from '../__tests__/receipt-fixture';
import { ReceiptCountingCard } from './receipt-counting-card';

describe('ReceiptCountingCard', () => {
  it('donne l’état choisi à chaque lecture, et le champ le redit', async () => {
    const { desk, provider } = deskDouble();
    TestBed.configureTestingModule({ providers: [provider] });
    const fixture = TestBed.createComponent(ReceiptCountingCard);
    await fixture.whenStable();
    const card = fixture.componentInstance;
    await card.scan('A');
    card.choose('damaged');
    await fixture.whenStable();
    await card.scan('B');
    expect(desk.scan.mock.calls).toEqual([
      ['A', 'good'],
      ['B', 'damaged'],
    ]);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('ABÎMÉE');
  });
});
