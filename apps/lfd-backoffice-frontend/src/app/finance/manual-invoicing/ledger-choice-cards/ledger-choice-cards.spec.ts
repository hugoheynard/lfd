import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { describe, expect, it } from 'vitest';

import { LedgerChoiceCards } from './ledger-choice-cards';

function render(activities: readonly { id: string; name: string; accounts: [] }[]) {
  TestBed.configureTestingModule({ imports: [LedgerChoiceCards] });
  const fixture = TestBed.createComponent(LedgerChoiceCards);
  fixture.componentRef.setInput('activities', activities);
  fixture.componentRef.setInput('value', 'unclassified');
  fixture.detectChanges();
  const choose = (side: string): void => {
    fixture.debugElement
      .query(By.css('[data-ledger-side]'))
      .triggerEventHandler('valueChange', side);
    fixture.detectChanges();
  };
  const activityField = () => fixture.debugElement.query(By.css('[data-ledger-activity]'));
  return { fixture, choose, activityField, value: () => fixture.componentInstance.value() };
}

const SALES = [
  { id: 'btob-sales-pf', name: 'BTOB - ventes PF', accounts: [] as [] },
  { id: 'events', name: 'Événements', accounts: [] as [] },
];

describe('LedgerChoiceCards', () => {
  it('traduit chaque carte en activité, et ne demande laquelle que dans l’export', () => {
    const cards = render(SALES);
    expect(cards.activityField()).toBeNull();

    cards.choose('export');
    expect(cards.value()).toBe('btob-sales-pf');
    cards.activityField().triggerEventHandler('selectionChange', 'events');
    expect(cards.value()).toBe('events');

    cards.choose('outside');
    expect(cards.value()).toBe('outside-ledger');
    expect(cards.activityField()).toBeNull();
  });

  it('ferme « Hors circuits » à une pièce réglée au compte, et dit pourquoi', () => {
    const cards = render(SALES);
    cards.fixture.componentRef.setInput('onAccount', true);
    cards.fixture.detectChanges();
    const text = (cards.fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('entrerait dans un prélèvement');
  });

  it('ne change rien quand aucune activité de vente n’est connue', () => {
    const cards = render([]);
    cards.choose('export');
    expect(cards.value()).toBe('unclassified');
  });
});
