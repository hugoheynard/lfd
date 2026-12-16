import { describe, expect, it } from 'vitest';

import { shownArea } from './fallback-reader';
import { nearestFirst } from './seen-code';

const at = (x: number, y: number) => ({ x, y, width: 10, height: 10 });

describe('nearestFirst', () => {
  it('rend d’abord le code visé, sans les codes vides', () => {
    const codes = [
      { rawValue: 'FS-BORD', format: 'qr_code', boundingBox: at(0, 0) },
      { rawValue: '', format: 'ean_13', boundingBox: at(50, 50) },
      { rawValue: '4006381333931', format: 'ean_13', boundingBox: at(40, 45) },
    ];
    expect(nearestFirst(codes, 100, 100)).toEqual([
      { text: '4006381333931', kind: 'linear' },
      { text: 'FS-BORD', kind: 'qr' },
    ]);
  });
});

describe('un UPC-A', () => {
  it('se lit en 13 chiffres, comme le QR imprimé à côté', () => {
    const codes = [{ rawValue: '036000291452', format: 'upc_a', boundingBox: at(0, 0) }];
    expect(nearestFirst(codes, 10, 10)).toEqual([{ text: '0036000291452', kind: 'linear' }]);
  });
});

describe('shownArea', () => {
  it('garde la part montrée à l’écran, à pleine résolution', () => {
    const portrait = { videoWidth: 1080, videoHeight: 1920, clientWidth: 360, clientHeight: 320 };
    expect(shownArea(portrait)).toEqual({ x: 0, y: 480, width: 1080, height: 960 });
  });

  it('sans mesure, prend toute l’image', () => {
    const hidden = { videoWidth: 1280, videoHeight: 720, clientWidth: 0, clientHeight: 0 };
    expect(shownArea(hidden)).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
  });
});
