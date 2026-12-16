import { describe, expect, it } from 'vitest';

import { TSHIRT } from '../__tests__/purchasing-fixture';
import { contentLabel } from './order-words';

describe('contentLabel', () => {
  it('nomme chaque article quand l’API le fait, et garde la référence sinon', () => {
    expect(
      contentLabel([
        { sku: 'FS-A-M', pieces: 8, article: TSHIRT },
        { sku: 'FS-CAP', pieces: 1 },
      ]),
    ).toBe('FS-A-M, T-shirt Folie, M, Noir × 8 ; FS-CAP × 1');
  });
});
