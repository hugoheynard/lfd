import { describe, expect, it } from 'vitest';

import { qrMatrix } from '../../../../shared/qr-code/qr';
import { sizedQr } from './label-qr';

const SKU = 'FS-K7M3QT-M-03';

describe('sizedQr', () => {
  it('dessine chaque module noir, dans le carré et pas plus fin que 0,33 mm', () => {
    const qr = sizedQr(SKU, 14);
    const { dim, dark } = qrMatrix(SKU);
    expect(qr).toMatchObject({ text: SKU, dim });
    expect((qr?.moduleMm ?? 0) * dim).toBeCloseTo(14);
    expect(qr?.moduleMm).toBeGreaterThanOrEqual(0.33);
    const widths = [...(qr?.path.matchAll(/h(\d+)v/gu) ?? [])].map(([, width]) => Number(width));
    expect(widths.reduce((sum, width) => sum + width, 0)).toBe(dark.length);
    // Le coin du premier repère, après 4 modules blancs : 7 modules d'un trait.
    expect(qr?.path.startsWith('M4 4h7v1h-7z')).toBe(true);
  });

  it('refuse une référence dont les modules seraient trop fins', () => {
    expect(sizedQr(`FS-${'X'.repeat(80)}`, 14)).toBeNull();
  });
});
