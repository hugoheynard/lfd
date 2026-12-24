import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FoldListboxComponent } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { NEW_SLOT, type SlotDraft } from '../data/recurring-draft';
import { EMPTY_TEXT } from '../data/text-draft';
import { RecurringSlots } from './recurring-slots';

const EVENING: SlotDraft = {
  ...NEW_SLOT,
  id: 'soir',
  weekdays: [1, 5],
  startTime: '17:30',
  title: { fr: 'Folie Cycling', en: '' },
  text: { fr: 'Sur le vélo.', en: '' },
  endTime: '18:15',
  capacity: 30,
};

const ADDED: SlotDraft = {
  ...EVENING,
  id: null,
  weekdays: [],
  title: EMPTY_TEXT,
  text: EMPTY_TEXT,
};

@Component({
  imports: [RecurringSlots],
  template: `<app-fe-recurring-slots [(slots)]="slots" [themes]="themes" />`,
})
class Host {
  readonly slots = signal<readonly SlotDraft[]>([EVENING]);
  readonly themes = [
    { value: 't_1', label: 'Disco' },
    { value: 't_2', label: 'Funk' },
  ];
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const card = fixture.debugElement.query(By.directive(RecurringSlots))
    .componentInstance as RecurringSlots;
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, host: fixture.componentInstance, card, root };
}

describe('RecurringSlots', () => {
  it('coche et décoche un jour, rangés dans l’ordre de la semaine', async () => {
    const { host, card } = await render();
    card.toggle(0, 3, true);
    expect(host.slots()[0]?.weekdays).toEqual([1, 3, 5]);
    card.toggle(0, 1, false);
    expect(host.slots()[0]?.weekdays).toEqual([3, 5]);
  });

  it('un créneau ajouté est neuf : l’heure et les places du dernier, ni ses jours ni ce que le public lit', async () => {
    const { fixture, host, card, root } = await render();
    expect(root.querySelector('[data-remove-slot]')).toBeNull();
    card.add();
    await fixture.whenStable();
    expect(host.slots()[1]).toEqual(ADDED);
    expect(root.querySelectorAll('[data-remove-slot]')).toHaveLength(2);
    card.set(1, { startTime: '09:30' });
    card.remove(0);
    expect(host.slots()).toEqual([{ ...ADDED, startTime: '09:30' }]);
  });

  /** Régression : un créneau partait au premier clic, sans confirmation. */
  it('retirer un créneau se confirme sur place', async () => {
    const { fixture, host, card, root } = await render();
    card.add();
    await fixture.whenStable();
    const click = async (find: () => HTMLElement | null | undefined) => {
      find()?.click();
      await fixture.whenStable();
    };
    const button = (text: string) =>
      [...root.querySelectorAll('button')].find((each) => each.textContent?.trim() === text);
    await click(() => root.querySelector<HTMLElement>('[data-remove-slot]'));
    expect(host.slots()).toHaveLength(2);
    await click(() => button('Garder'));
    expect(host.slots()).toHaveLength(2);
    await click(() => root.querySelector<HTMLElement>('[data-remove-slot]'));
    await click(() => button('Retirer'));
    expect(host.slots()).toEqual([ADDED]);
  });

  it('dit sans ouvrir ce que le créneau a en propre', async () => {
    const { fixture, host, root } = await render();
    const look = () => root.querySelector('[data-look]')?.textContent ?? '';
    expect(root.textContent).toContain('Folie Cycling · lun, ven 17:30');
    expect(look()).toContain('Texte et affiche : son texte');
    host.slots.set([{ ...EVENING, posterUrl: 'velo.jpg' }]);
    await fixture.whenStable();
    expect(look()).toContain('son texte et son affiche');
    host.slots.set([NEW_SLOT]);
    await fixture.whenStable();
    expect(look()).toContain('ceux de l’événement récurrent');
  });

  it('chaque créneau a ses thèmes ; la liste d’ajout revient vide', async () => {
    const { fixture, host, card } = await render();
    card.add();
    await fixture.whenStable();
    const lists = () => fixture.debugElement.queryAll(By.css('[data-add-theme]'));
    const before = lists()[1];
    (before?.componentInstance as FoldListboxComponent<string>).selectionChange.emit('t_1');
    await fixture.whenStable();
    expect(host.slots().map(({ themeIds }) => themeIds)).toEqual([[], ['t_1']]);
    expect(lists()[1]?.nativeElement).not.toBe(before?.nativeElement);
    card.addTheme(1, 't_2');
    card.setTheme(1, 0, 't_2');
    card.removeTheme(1, 1);
    expect(host.slots()[1]?.themeIds).toEqual(['t_2']);
  });
});
