import { inputBinding } from '@angular/core';

import { mount } from '../table/table-testing';
import { ChoiceList } from './choice-list';

it('ne choisit rien à la place de la personne', async () => {
  const { host, click } = mount(ChoiceList, [
    inputBinding('label', () => 'Une allergie ?'),
    inputBinding('choices', () => [
      { key: 'none', label: 'Aucune' },
      { key: 'some', label: 'Oui' },
    ]),
  ]);
  const pressed = () =>
    [...host.querySelectorAll('button')].map((one) => one.getAttribute('aria-pressed'));
  expect(pressed()).toEqual(['false', 'false']);
  await click('[data-choice="some"]');
  expect(pressed()).toEqual(['false', 'true']);
  expect(host.querySelector('fieldset legend')?.textContent).toContain('Une allergie ?');
});
