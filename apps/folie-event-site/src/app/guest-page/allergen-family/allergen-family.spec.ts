import { inputBinding, outputBinding, signal } from '@angular/core';

import { mount } from '../../shared/table/table-testing';
import { AllergenFamily } from './allergen-family';

const NUTS = {
  key: 'nuts',
  label: 'Fruits à coque',
  entries: [
    { code: 'hazelnut', label: 'Noisettes' },
    { code: 'almond', label: 'Amandes' },
  ],
};

function open(family = NUTS) {
  const chosen = signal<ReadonlySet<string>>(new Set());
  const toggled = vi.fn();
  const screen = mount(AllergenFamily, [
    inputBinding('family', () => family),
    inputBinding('chosen', chosen),
    outputBinding('toggled', toggled),
  ]);
  return { ...screen, chosen, toggled };
}

describe('une famille d’allergènes', () => {
  it('se coche entière', async () => {
    const { click, toggled } = open();
    await click('input');
    expect(toggled).toHaveBeenCalledWith({ kind: 'category', key: 'nuts' });
  });

  it('s’ouvre pour un seul élément, qui n’existe pas au clavier tant qu’elle est fermée', async () => {
    const { host, click, toggled } = open();
    expect(host.querySelectorAll('input')).toHaveLength(1);
    await click('fold-disclosure button');
    expect(host.querySelectorAll('input')).toHaveLength(3);
    await click('.entries input');
    expect(toggled).toHaveBeenCalledWith({ kind: 'entry', key: 'hazelnut' });
  });

  it('cochée entière, n’a rien à préciser', () => {
    const { host, chosen, fixture } = open();
    chosen.set(new Set(['category:nuts']));
    fixture.detectChanges();
    expect(host.querySelector('fold-disclosure')).toBeNull();
  });

  it('d’un seul élément du même nom, n’a rien à préciser', () => {
    const milk = { key: 'milk', label: 'Lait', entries: [{ code: 'milk', label: 'Lait' }] };
    expect(open(milk).host.querySelector('fold-disclosure')).toBeNull();
  });
});
