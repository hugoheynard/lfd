import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { MARCH } from '../__tests__/value-fixture';
import { PeriodForm } from './period-form';

async function render() {
  const fixture = TestBed.createComponent(PeriodForm);
  fixture.componentRef.setInput('days', MARCH);
  fixture.componentRef.setInput('today', '2025-04-02');
  const chosen = vi.fn();
  fixture.componentInstance.chosen.subscribe(chosen);
  await fixture.whenStable();
  return { form: fixture.componentInstance, chosen };
}

describe('PeriodForm', () => {
  it('n’envoie ni la période déjà montrée, ni une période à l’envers', async () => {
    const { form, chosen } = await render();
    form.show();
    form.to.set('2025-02-01');
    form.show();
    expect(chosen).not.toHaveBeenCalled();
    form.to.set('2025-03-15');
    form.show();
    expect(chosen).toHaveBeenCalledWith({ from: '2025-03-01', to: '2025-03-15' });
  });

  it('propose le mois en cours et le mois fini', async () => {
    const { form, chosen } = await render();
    form.thisMonth();
    form.previousMonth();
    expect(chosen.mock.calls).toEqual([[{ from: '2025-04-01', to: '2025-04-02' }], [MARCH]]);
  });
});
