import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { DayForm } from './day-form';

async function render(saved: string | null, confirmMessage: string | null) {
  const fixture = TestBed.createComponent(DayForm);
  fixture.componentRef.setInput('label', 'Arrivée');
  fixture.componentRef.setInput('action', 'Constater');
  fixture.componentRef.setInput('saved', saved);
  fixture.componentRef.setInput('confirmMessage', confirmMessage);
  const sent: string[] = [];
  fixture.componentInstance.submitted.subscribe((day) => sent.push(day));
  await fixture.whenStable();
  return { form: fixture.componentInstance, sent };
}

describe('DayForm', () => {
  it('ne renvoie ni un jour vide ni le jour déjà écrit', async () => {
    const { form, sent } = await render('2020-03-01', null);
    form.ask();
    form.day.set('');
    form.ask();
    expect(sent).toEqual([]);
    form.day.set('2020-03-04');
    form.ask();
    expect(sent).toEqual(['2020-03-04']);
  });

  it('un geste à confirmer ne part pas sur la touche Entrée', async () => {
    const { form, sent } = await render(null, 'Sans retour.');
    form.day.set('2020-03-04');
    form.ask();
    expect(sent).toEqual([]);
    form.send();
    expect(sent).toEqual(['2020-03-04']);
  });
});
