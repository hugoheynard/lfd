import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FoldListboxComponent } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { CardAccounts } from '../data/card-accounts';
import { NEW_RECURRING, NEW_TEMPLATE, type RecurringDraft } from '../data/recurring-draft';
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
  const addList = () => fixture.debugElement.query(By.css('[data-add-theme]'));
  return { fixture, host: fixture.componentInstance, form, addList };
}

describe('RecurringForm', () => {
  it('la liste « Ajouter un thème » revient vide après chaque ajout', async () => {
    const { fixture, host, addList } = await render();
    const before = addList();
    (before.componentInstance as FoldListboxComponent<string>).selectionChange.emit('t_1');
    await fixture.whenStable();
    expect(host.draft().themeIds).toEqual(['t_1']);
    const after = addList();
    expect(after.nativeElement).not.toBe(before.nativeElement);
    expect((after.componentInstance as FoldListboxComponent<string>).value()).toBeNull();
  });

  it('remplace et retire un thème de la rotation à son rang', async () => {
    const { host, form } = await render();
    form.addTheme('t_1');
    form.addTheme('t_2');
    form.setTheme(0, 't_2');
    expect(host.draft().themeIds).toEqual(['t_2', 't_2']);
    form.removeTheme(1);
    expect(host.draft().themeIds).toEqual(['t_2']);
  });

  it('un tarif ajouté part des valeurs du modèle neuf ; se règle et se retire à son rang', async () => {
    const { host, form } = await render();
    form.addTicket();
    form.addTicket();
    form.setTicket(1, { price: '8' });
    expect(host.draft().tickets).toEqual([NEW_TEMPLATE, { ...NEW_TEMPLATE, price: '8' }]);
    form.removeTicket(0);
    expect(host.draft().tickets).toEqual([{ ...NEW_TEMPLATE, price: '8' }]);
  });

  it('dit la cadence d’après le premier jour', async () => {
    const { fixture, host, form } = await render();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Le jour de la première date',
    );
    form.set({ startsOn: '2030-01-03', everyWeeks: 2 });
    await fixture.whenStable();
    expect(host.draft().everyWeeks).toBe(2);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Un jeudi toutes les 2 semaines.',
    );
  });
});
