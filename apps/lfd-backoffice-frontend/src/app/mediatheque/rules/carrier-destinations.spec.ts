import type { MediaCarrierView } from '@lfd/pim-contracts';
import { describe, expect, it } from 'vitest';

import { carrierPath, carrierWord } from './carrier-destinations';

const carrier = (kind: MediaCarrierView['kind'], id: string): MediaCarrierView => ({
  kind,
  id,
  label: 'x',
});

describe('où mène un porteur', () => {
  it('nomme chaque sorte de porteur', () => {
    expect(carrierWord(carrier('product', 'p1'))).toBe('Fiche');
    expect(carrierWord(carrier('category', 'c1'))).toBe('Famille');
    expect(carrierWord(carrier('storefront', 'v'))).toBe('Vitrine');
    expect(carrierWord(carrier('operation', 'noel'))).toBe('Opération');
    expect(carrierWord(carrier('folie_shop_product', 'p1'))).toBe('Produit Folie Shop');
    expect(carrierWord(carrier('folie_shop_collection', 'c1'))).toBe('Collection Folie Shop');
    expect(carrierWord(carrier('folie_event_theme', 't1'))).toBe('Thème Folie Events');
    expect(carrierWord(carrier('folie_event_event', 'e1'))).toBe('Événement Folie Events');
    expect(carrierWord(carrier('restricted', 'x'))).toBe('Accès réservé');
  });

  it('n’ouvre ni un thème, sans écran, ni un porteur réservé', () => {
    expect(carrierPath(carrier('folie_event_theme', 't1'))).toBeNull();
    expect(carrierPath(carrier('restricted', 'x'))).toBeNull();
  });

  it('mène aux fiches et aux familles du référentiel, et à la vitrine sans identifiant', () => {
    expect(carrierPath(carrier('product', 'p1'))).toEqual(['/pim', 'produits', 'p1']);
    expect(carrierPath(carrier('category', 'c1'))).toEqual(['/pim', 'categories', 'c1']);
    expect(carrierPath(carrier('storefront', 'v'))).toEqual(['/vitrine']);
    expect(carrierPath(carrier('operation', 'noel'))).toEqual(['/operations', 'noel']);
    expect(carrierPath(carrier('folie_shop_product', 'p1'))).toEqual([
      '/folie-shop',
      'produits',
      'p1',
    ]);
    expect(carrierPath(carrier('folie_shop_collection', 'c1'))).toEqual([
      '/folie-shop',
      'collections',
      'c1',
    ]);
  });
});
