import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { EAN } from '../__tests__/label-fixture';
import { ean13 } from '../data/ean13';
import { BarcodeSvg } from './barcode-svg';

describe('BarcodeSvg', () => {
  it('dessine chaque barre à sa place, zones blanches comprises, en millimètres', async () => {
    const fixture = TestBed.createComponent(BarcodeSvg);
    fixture.componentRef.setInput('sized', { code: ean13(EAN), moduleMm: 0.3 });
    await fixture.whenStable();
    const svg = (fixture.nativeElement as HTMLElement).querySelector('svg');
    expect(svg?.getAttribute('viewBox')).toBe('0 0 113 1');
    expect(Number.parseFloat(svg?.style.width ?? '')).toBeCloseTo(33.9);
    const path = svg?.querySelector('path')?.getAttribute('d') ?? '';
    // La première barre commence après les 11 modules blancs de gauche.
    expect(path.startsWith('M11 0h1v1h-1z')).toBe(true);
    expect(path.match(/M/gu)).toHaveLength(30);
  });
});
