import { expect, it } from 'vitest';

import { ticket } from '../data/__tests__/door-fixture';
import { searchTickets } from './search-key';

it('trouve sans accent, dans le désordre, par l’acheteur comme par l’invité, ou par le code', () => {
  const row = ticket('t1', { holderName: 'Hélène D’Arc', attendeeName: 'Zoé Petit' });
  for (const text of ['helene', 'arc hel', 'ZOE', 'petit zoé', 'codet1', 'Helnée']) {
    expect(searchTickets([row], text)).toEqual([row]);
  }
  expect(searchTickets([row], 'zoé martin')).toEqual([]);
  expect(searchTickets([row], 'code')).toEqual([]);
});
