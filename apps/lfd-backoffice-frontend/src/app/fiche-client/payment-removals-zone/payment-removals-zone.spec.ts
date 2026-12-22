import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { PaymentRemovalsZone, type PaymentRemoval } from './payment-removals-zone';

const MONTHLY: PaymentRemoval = {
  key: 'monthly',
  label: 'Retirer le paiement au compte',
  consequence: 'Le client devra régler à la commande, dès la prochaine.',
  question: 'Retirer le paiement au compte à ce client ?',
  match: 'Paiement au compte',
};

function render(actions: readonly PaymentRemoval[]) {
  const fixture = TestBed.createComponent(PaymentRemovalsZone);
  fixture.componentRef.setInput('actions', actions);
  const removed: string[] = [];
  fixture.componentInstance.remove.subscribe((key) => removed.push(key));
  fixture.detectChanges();
  return { fixture, host: fixture.nativeElement as HTMLElement, removed };
}

describe('PaymentRemovalsZone', () => {
  it('n’affiche rien quand il n’y a rien à retirer', () => {
    // Une section « dangereuse » toujours affichée cesse d'être lue.
    expect(render([]).host.querySelector('fold-danger-zone')).toBeNull();
  });

  it('ne retire qu’une fois le mot exact tapé', () => {
    const { fixture, host, removed } = render([MONTHLY]);
    const last = (): HTMLButtonElement | undefined =>
      [...host.querySelectorAll('button')]
        .filter((b) => b.textContent?.trim() === 'Retirer')
        .at(-1);

    last()?.click();
    fixture.detectChanges();
    expect(last()?.disabled).toBe(true);

    const field = host.querySelector('input');
    if (field === null) {
      throw new Error('Le champ de confirmation manque.');
    }
    field.value = MONTHLY.match;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    last()?.click();

    expect(removed).toEqual(['monthly']);
  });
});
