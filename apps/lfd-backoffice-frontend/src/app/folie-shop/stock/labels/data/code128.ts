import { type Barcode, barsOf } from './barcode';

/**
 * Les 107 motifs du Code 128 (ISO/IEC 15417), par valeur de symbole : largeurs
 * alternées barre, blanc, barre… Chacun fait 11 modules ; le dernier, l'arrêt,
 * en fait 13.
 */
export const CODE128_PATTERNS: readonly string[] = [
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213',
  '221312 231212 112232 122132 122231 113222 123122 123221 223211 221132',
  '221231 213212 223112 312131 311222 321122 321221 312212 322112 322211',
  '212123 212321 232121 111323 131123 131321 112313 132113 132311 211313',
  '231113 231311 112133 112331 132131 113123 113321 133121 313121 211331',
  '231131 213113 213311 213131 311123 311321 331121 312113 312311 332111',
  '314111 221411 431111 111224 111422 121124 121421 141122 141221 112214',
  '112412 122114 122411 142112 142211 241211 221114 413111 241112 134111',
  '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141',
  '214121 412121 111143 111341 131141 114113 114311 411113 411311 113141',
  '114131 311141 411131 211412 211214 211232 2331112',
].flatMap((row) => row.split(' '));

const START_B = 104;
const START_C = 105;
const TO_C = 99;
const TO_B = 100;
const STOP = 106;
const CHECK_MODULUS = 103;
/** Le jeu B commence à l'espace. */
const FIRST_ASCII = 32;
const PRINTABLE = /^[ -~]+$/u;
const QUIET_MODULES = 10;
/** En dessous, passer en C (deux chiffres par symbole) coûte plus qu'il ne rend. */
const DIGITS_WORTH_AT_EDGE = 4;
const DIGITS_WORTH_INSIDE = 6;

/**
 * **Le Code 128 d'une référence**, en jeu B, et en jeu C pour les longues
 * suites de chiffres ; `null` si un caractère n'y existe pas (un accent).
 */
export function code128(text: string): Barcode | null {
  if (!PRINTABLE.test(text)) {
    return null;
  }
  const widths = code128Symbols(text)
    .flatMap((symbol) => [...(CODE128_PATTERNS[symbol] ?? '')])
    .map(Number);
  return {
    symbology: 'code128',
    text,
    bars: barsOf(widths),
    modules: widths.reduce((sum, width) => sum + width, 0),
    quietLeft: QUIET_MODULES,
    quietRight: QUIET_MODULES,
  };
}

/** Les symboles d'un texte : le départ, les données, la clé, l'arrêt. */
export function code128Symbols(text: string): readonly number[] {
  const symbols: number[] = [];
  let set: 'B' | 'C' | null = null;
  const enter = (next: 'B' | 'C'): void => {
    if (set !== next) {
      const start = next === 'B' ? START_B : START_C;
      symbols.push(set === null ? start : next === 'B' ? TO_B : TO_C);
      set = next;
    }
  };
  const inB = (part: string): void => {
    if (part !== '') {
      enter('B');
      symbols.push(...[...part].map((char) => char.charCodeAt(0) - FIRST_ASCII));
    }
  };
  for (const { 0: part, index } of text.matchAll(/\d+|\D+/gu)) {
    const atEdge = index === 0 || index + part.length === text.length;
    const worth = part.length >= (atEdge ? DIGITS_WORTH_AT_EDGE : DIGITS_WORTH_INSIDE);
    if (!/^\d/u.test(part) || !worth) {
      inB(part);
      continue;
    }
    const alone = part.length % 2;
    inB(part.slice(0, alone));
    enter('C');
    symbols.push(...(part.slice(alone).match(/\d\d/gu) ?? []).map(Number));
  }
  return [...symbols, code128Check(symbols), STOP];
}

/** La clé : le départ, plus chaque symbole fois son rang, modulo 103. */
export function code128Check(symbols: readonly number[]): number {
  return symbols.reduce((sum, value, rank) => sum + value * Math.max(rank, 1), 0) % CHECK_MODULUS;
}
