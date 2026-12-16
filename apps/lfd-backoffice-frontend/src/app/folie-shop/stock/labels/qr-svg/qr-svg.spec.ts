import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { sizedQr } from '../data/label-qr';
import { QrSvg } from './qr-svg';

describe('QrSvg', () => {
  it('occupe exactement son carré, en millimètres', async () => {
    const fixture = TestBed.createComponent(QrSvg);
    fixture.componentRef.setInput('sized', sizedQr('FS-K7M3QT-M-03', 14));
    await fixture.whenStable();
    const svg = (fixture.nativeElement as HTMLElement).querySelector('svg');
    expect(svg?.getAttribute('viewBox')).toBe('0 0 29 29');
    expect(Number.parseFloat(svg?.style.width ?? '')).toBeCloseTo(14);
    expect(Number.parseFloat(svg?.style.height ?? '')).toBeCloseTo(14);
  });
});
