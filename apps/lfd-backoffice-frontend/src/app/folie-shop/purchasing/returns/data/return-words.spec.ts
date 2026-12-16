import { describe, expect, it } from 'vitest';

import { RETURN } from '../__tests__/return-fixture';
import { sameDeparture } from './return-words';

describe('sameDeparture', () => {
  it('voit une quantité ou un état changés, pas le reste', () => {
    expect(sameDeparture(RETURN, { ...RETURN, supplierName: 'Renommé' })).toBe(true);
    expect(sameDeparture(RETURN, { ...RETURN, status: 'shipped' })).toBe(false);
    const lines = RETURN.lines.map((line) => ({ ...line, pieces: 7 }));
    expect(sameDeparture(RETURN, { ...RETURN, lines })).toBe(false);
  });
});
