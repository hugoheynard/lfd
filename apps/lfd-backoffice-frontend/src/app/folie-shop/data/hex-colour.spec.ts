import { describe, expect, it } from 'vitest';

import { normalizedHex, previewHex } from './hex-colour';

describe('la pastille d’une couleur', () => {
  it('ajoute le # qui manque, sans rien refuser', () => {
    expect(normalizedHex(' 1a1a1a ')).toBe('#1a1a1a');
    expect(normalizedHex('#ABC')).toBe('#ABC');
    expect(normalizedHex('')).toBe('');
  });

  it('ne peint un aperçu que pour un #RRGGBB', () => {
    expect(previewHex('1a1a1a')).toBe('#1A1A1A');
    expect(previewHex('#abc')).toBeNull();
  });
});
