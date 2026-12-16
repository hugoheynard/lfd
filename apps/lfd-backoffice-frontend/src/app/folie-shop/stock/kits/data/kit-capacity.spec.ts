import { describe, expect, it } from 'vitest';

import { heldAt, RECIPE } from '../__tests__/kit-fixture';
import { componentRows, freeAt, kitsInWarehouse, kitsPossible } from './kit-capacity';

const STOCK = [
  heldAt('FS-MUG', { bin_a: 7, bin_g: 10 }),
  heldAt('FS-CAP', { bin_a: 5 }),
  heldAt('FS-BOX', { bin_a: 4 }, 1),
];

describe('kitsPossible', () => {
  it('assembler : le composant le plus court à cette adresse décide', () => {
    expect(kitsPossible('assemble', RECIPE, STOCK, 'bin_a')).toBe(3);
    expect(kitsPossible('assemble', RECIPE, STOCK, 'bin_g')).toBe(0);
    expect(kitsInWarehouse(RECIPE, STOCK)).toBe(5);
  });

  it('désassembler : les kits de cette adresse, moins ceux qui sont promis', () => {
    expect(kitsPossible('disassemble', RECIPE, STOCK, 'bin_a')).toBe(3);
    expect(kitsPossible('disassemble', RECIPE, STOCK, 'bin_g')).toBe(0);
  });

  it('ne compte pas ce qui est promis, ni un article absent', () => {
    expect(freeAt([heldAt('FS-MUG', { bin_a: 7, bin_g: 3 }, 8)], 'FS-MUG', 'bin_a')).toBe(2);
    expect(freeAt([], 'FS-MUG', 'bin_a')).toBe(0);
  });
});

describe('componentRows', () => {
  it('dit ce qu’il faut, ce qu’il y a et ce qui manque', () => {
    const [mug, cap] = componentRows(RECIPE, STOCK, 'bin_a', 4);
    expect(mug).toMatchObject({ name: 'Mug', perKit: 2, needed: 8, free: 7, missing: 1 });
    expect(cap).toMatchObject({ needed: 4, free: 5, missing: 0 });
  });
});
