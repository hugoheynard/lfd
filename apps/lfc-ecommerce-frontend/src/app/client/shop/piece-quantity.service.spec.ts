import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { ProductAudience } from '../audience/product-audience.service';
import { CartEntries } from '../cart/cart-entries';
import { ClientCart } from '../cart/client-cart.service';
import { CartAnnouncer } from './cart-announcer.service';
import { PieceQuantity } from './piece-quantity.service';

const SLICED = [{ group: 'g_slice', choice: 'sliced', quantity: 2 }];

function boot(gesture: 'applied' | 'signInRequired' | 'shelfLimited') {
  const calls: unknown[] = [];
  TestBed.configureTestingModule({
    providers: [
      {
        provide: ClientCart,
        useValue: {
          quantityOf: () => 0,
          setQuantity: (id: string, quantity: number) => {
            calls.push(['quantity', id, quantity]);
            return gesture;
          },
          setOptions: (id: string, choices: unknown) => calls.push(['options', id, choices]),
        },
      },
      { provide: ProductAudience, useValue: { record: () => undefined } },
      { provide: CartEntries, useValue: { entered: () => undefined } },
      {
        provide: CartAnnouncer,
        useValue: { announce: () => undefined, announceShelfLimit: () => undefined },
      },
    ],
  });
  return { calls, pieces: TestBed.inject(PieceQuantity) };
}

describe('PieceQuantity', () => {
  it('pose la quantité PUIS les options : le panier refuse des options sans ligne', () => {
    const { calls, pieces } = boot('applied');

    expect(pieces.set('SKU-1', 3, SLICED)).toBe(true);
    expect(calls).toEqual([
      ['quantity', 'SKU-1', 3],
      ['options', 'SKU-1', SLICED],
    ]);
  });

  it('sans options dites, comme depuis la vignette, ne touche pas à celles de la ligne', () => {
    const { calls, pieces } = boot('applied');

    expect(pieces.set('SKU-1', 4)).toBe(true);
    expect(calls).toEqual([['quantity', 'SKU-1', 4]]);
  });

  it.each(['signInRequired', 'shelfLimited'] as const)(
    '%s : la fiche reste ouverte, aucune option ne bouge',
    (gesture) => {
      const { calls, pieces } = boot(gesture);

      expect(pieces.set('SKU-1', 3, SLICED)).toBe(false);
      expect(calls).toEqual([['quantity', 'SKU-1', 3]]);
    },
  );
});
