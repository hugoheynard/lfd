import { expect, it } from 'vitest';

import { ticket } from '../data/__tests__/door-fixture';
import { matches, searchKey } from './search-key';

it('trouve sans accent, dans le désordre, par l’acheteur comme par l’invité, ou par le code', () => {
  const row = ticket('t1', { holderName: 'Hélène D’Arc', attendeeName: 'Zoé Petit' });
  for (const text of ['helene', 'arc hel', 'ZOE', 'petit zoé', 'codet1']) {
    expect(matches(row, searchKey(text))).toBe(true);
  }
  expect(matches(row, searchKey('zoé martin'))).toBe(false);
  expect(matches(row, searchKey('code'))).toBe(false);
});
