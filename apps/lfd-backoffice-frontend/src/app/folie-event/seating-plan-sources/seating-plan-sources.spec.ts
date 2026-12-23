import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { source } from '../__tests__/seating-fixtures';
import { SeatingPlanSources } from './seating-plan-sources';

const OTHER_DATE = source('s_7');
const POSTPONED = source('s_0', { carriesGuests: true });

async function render(sources = [OTHER_DATE, POSTPONED], busy = false) {
  const fixture = TestBed.createComponent(SeatingPlanSources);
  fixture.componentRef.setInput('sources', sources);
  fixture.componentRef.setInput('busy', busy);
  const carried = vi.fn();
  fixture.componentInstance.carried.subscribe(carried);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, form: fixture.componentInstance, root, carried };
}

describe('SeatingPlanSources', () => {
  it('propose le report d’abord, et dit que tout est repris', async () => {
    const { form, root, carried } = await render();
    expect(root.querySelector('[data-carries]')?.textContent).toBe(
      'Tables, tablées, places, codes, fêtes et allergies sont repris.',
    );
    form.carry();
    expect(carried).toHaveBeenCalledExactlyOnceWith(POSTPONED.subject);
  });

  it('d’une autre date, seulement les tables et les réglages', async () => {
    const { fixture, form, root, carried } = await render();
    form.chosenKey.set('folie_event_session/s_7');
    await fixture.whenStable();
    expect(root.querySelector('[data-carries]')?.textContent).toBe(
      'Seulement les tables et les réglages.',
    );
    form.carry();
    expect(carried).toHaveBeenCalledExactlyOnceWith(OTHER_DATE.subject);
  });

  it('pendant l’envoi, rien ne repart', async () => {
    const { form, carried } = await render([OTHER_DATE], true);
    form.carry();
    expect(carried).not.toHaveBeenCalled();
  });
});
