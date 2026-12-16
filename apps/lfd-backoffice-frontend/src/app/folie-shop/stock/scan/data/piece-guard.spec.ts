import { describe, expect, it } from 'vitest';

import { GONE_MS, PieceGuard } from './piece-guard';
import type { SeenCode } from './seen-code';

const EAN: SeenCode = { text: '4006381333931', kind: 'linear' };
const EAN_2: SeenCode = { text: '5901234123457', kind: 'linear' };
const QR: SeenCode = { text: 'FS-K7M3QT-M-03', kind: 'qr' };
const QR_2: SeenCode = { text: 'FS-K7M3QT-L-03', kind: 'qr' };
const CODE_128: SeenCode = { text: QR.text, kind: 'linear' };
const EAN_QR: SeenCode = { text: EAN.text, kind: 'qr' };

/** Une image toutes les 200 ms : ce qui se compte. */
function count(frames: readonly (readonly SeenCode[])[]): readonly string[] {
  const guard = new PieceGuard();
  return frames.flatMap((codes, rank) => guard.next(codes, rank * 200) ?? []);
}
const GONE = Array<readonly SeenCode[]>(Math.ceil(GONE_MS / 200)).fill([]);

const twice = (...codes: readonly SeenCode[]) => [codes, codes];

describe('PieceGuard', () => {
  it('un code tenu compte une pièce, même mal lu par moments ; parti puis revenu, une seconde', () => {
    expect(count([...twice(EAN), [], [], ...twice(EAN)])).toEqual([EAN.text]);
    expect(count([...twice(EAN), ...GONE, ...twice(EAN)])).toEqual([EAN.text, EAN.text]);
  });

  it('un code-barres lu une seule fois est peut-être mal lu : il ne compte pas', () => {
    expect(count([[EAN_2], ...twice(EAN), [EAN_2], [EAN]])).toEqual([EAN.text]);
  });

  it.each([
    ['Code 128', CODE_128, QR],
    ['EAN-13', EAN, EAN_QR],
  ])('le %s et le QR d’une étiquette disent le même texte : une pièce', (_, bars, qr) => {
    const label = [...twice(bars, qr), [qr, bars], [qr], [], ...twice(bars)];
    expect(count(label)).toEqual([bars.text]);
    expect(count([[qr], ...twice(bars), [qr]])).toEqual([bars.text]);
  });

  it('un GTIN puis une référence sont deux pièces, même coup sur coup', () => {
    expect(count([...twice(EAN), [QR]])).toEqual([EAN.text, QR.text]);
    expect(count([[QR], ...twice(EAN)])).toEqual([QR.text, EAN.text]);
  });

  it('compte l’article suivant sans attendre, et ne recompte pas le précédent resté visible', () => {
    const next = [...twice(EAN), ...twice(EAN_2, EAN), ...twice(EAN, EAN_2), ...twice(EAN_2)];
    expect(count(next)).toEqual([EAN.text, EAN_2.text]);
    expect(count([[QR], [QR_2, QR], [QR, QR_2]])).toEqual([QR.text, QR_2.text]);
  });

  it('un voisin au bord de l’image se compte quand on le vise', () => {
    expect(count([...twice(EAN, EAN_2), ...twice(EAN_2)])).toEqual([EAN.text, EAN_2.text]);
  });
});
