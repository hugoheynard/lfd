import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { describe, expect, it } from 'vitest';

import { CardAccounts } from '../data/card-accounts';
import {
  NEW_RECURRING,
  NEW_SLOT,
  NEW_TEMPLATE,
  type RecurringDraft,
} from '../data/recurring-draft';
import { RecurringForm } from './recurring-form';

@Component({
  imports: [RecurringForm],
  template: `<app-fe-recurring-form
    [(draft)]="draft"
    [venues]="[]"
    [themes]="themes"
    [accounts]="accounts"
  />`,
})
class Host {
  readonly draft = signal<RecurringDraft>(NEW_RECURRING);
  readonly accounts = new CardAccounts();
  readonly themes = [
    { value: 't_1', label: 'Disco' },
    { value: 't_2', label: 'Funk' },
  ];
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const form = fixture.debugElement.query(By.directive(RecurringForm))
    .componentInstance as RecurringForm;
  return { fixture, host: fixture.componentInstance, form };
}

describe('RecurringForm', () => {
  it('un tarif ajouté part des valeurs du modèle neuf ; se règle et se retire à son rang', async () => {
    const { host, form } = await render();
    form.addTicket();
    form.addTicket();
    form.setTicket(1, { price: '8' });
    expect(host.draft().tickets).toEqual([NEW_TEMPLATE, { ...NEW_TEMPLATE, price: '8' }]);
    form.removeTicket(0);
    expect(host.draft().tickets).toEqual([{ ...NEW_TEMPLATE, price: '8' }]);
  });

  it('la première date donne son jour au seul créneau qui n’en a pas', async () => {
    const { host, form } = await render();
    form.setPeriods([{ startsOn: '2030-01-03', endsOn: '' }]);
    expect(host.draft().slots.map(({ weekdays }) => weekdays)).toEqual([[4]]);
    form.setPeriods([{ startsOn: '2030-01-04', endsOn: '' }]);
    expect(host.draft().slots.map(({ weekdays }) => weekdays)).toEqual([[4]]);
  });

  it('dit les créneaux en clair, et marque les onglets où il manque quelque chose', async () => {
    const { fixture, host, form } = await render();
    const root = fixture.nativeElement as HTMLElement;
    const tab = (name: string) =>
      [...root.querySelectorAll('[role="tab"]')].find((each) => each.textContent?.includes(name));
    expect(tab('Créneaux')?.getAttribute('aria-label')).toContain('manque');
    form.set({
      periods: [{ startsOn: '2030-01-03', endsOn: '2030-03-28' }],
      everyWeeks: 2,
      slots: [{ ...NEW_SLOT, weekdays: [1, 2, 3, 4, 5], startTime: '17:30', capacity: 30 }],
    });
    await fixture.whenStable();
    expect(host.draft().everyWeeks).toBe(2);
    expect(root.textContent).toContain('lun–ven 17:30 · toutes les 2 semaines');
    expect(tab('Créneaux')?.getAttribute('aria-label') ?? '').not.toContain('manque');
    expect(tab('L’événement')?.getAttribute('aria-label')).toContain('manque');
  });

  it('la vente en cours de route se règle avec les tarifs, le plan de table avec l’événement', async () => {
    const { fixture } = await render();
    const root = fixture.nativeElement as HTMLElement;
    const panelOf = (field: string) =>
      root.querySelector(field)?.closest('fold-tab-panel')?.getAttribute('key');
    expect(panelOf('[data-late-sales]')).toBe('billetterie');
    expect(panelOf('[data-needs-seating]')).toBe('evenement');
  });
});
