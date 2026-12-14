import { describe, expect, it } from 'vitest';

import { reordered } from './reordered';

describe('reordered', () => {
  it('déplace un élément et garde une permutation exacte', () => {
    expect(reordered(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(reordered(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
  });

  it('ne rend rien quand le geste ne déplace rien', () => {
    expect(reordered(['a', 'b'], 1, 1)).toBeNull();
    expect(reordered(['a', 'b'], 0, -1)).toBeNull();
    expect(reordered(['a', 'b'], 1, 2)).toBeNull();
  });
});
