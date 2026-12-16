import { type Bar, type Barcode } from './barcode';

/** Les motifs GS1 du jeu A, par chiffre ; `1` : un module noir. C en est le négatif, B le miroir de C. */
const SET_A =
  '0001101 0011001 0010011 0111101 0100011 0110001 0101111 0111011 0110111 0001011'.split(' ');
/** Le premier chiffre ne se dessine pas : il se lit dans l'ordre des jeux A et B des six suivants. */
const PARITIES = 'AAAAAA AABABB AABBAB AABBBA ABAABB ABBAAB ABBBAA ABABAB ABABBA ABBABA'.split(' ');
const GUARD = '101';
const MIDDLE = '01010';
const LENGTH = 13;
const HALF = 7;
/** GS1 demande 11 modules blancs à gauche et 7 à droite. */
const QUIET_LEFT = 11;
const QUIET_RIGHT = 7;

/**
 * **L'EAN-13 d'un GTIN** de 13 chiffres, ou de 12 (un UPC-A), qui est le même
 * article précédé d'un zéro ; `null` pour toute autre longueur ou une clé fausse.
 */
export function ean13(gtin: string): Barcode | null {
  if (!/^\d{12,13}$/u.test(gtin)) {
    return null;
  }
  const text = gtin.padStart(LENGTH, '0');
  if (gtinCheck(text.slice(0, -1)) !== Number(text.at(-1))) {
    return null;
  }
  const modules = ean13Modules(text);
  return {
    symbology: 'ean13',
    text,
    bars: darkRuns(modules),
    modules: modules.length,
    quietLeft: QUIET_LEFT,
    quietRight: QUIET_RIGHT,
  };
}

/** Les 95 modules, `1` pour le noir. */
export function ean13Modules(text: string): string {
  const digits = [...text].map(Number);
  const parity = PARITIES[digits[0] ?? 0] ?? '';
  const left = digits
    .slice(1, HALF)
    .map((digit, rank) => (parity[rank] === 'B' ? setB(digit) : (SET_A[digit] ?? '')));
  return [GUARD, ...left, MIDDLE, ...digits.slice(HALF).map(setC), GUARD].join('');
}

/** La clé GS1 : poids 3 puis 1 en partant de la droite, complétée à la dizaine. */
export function gtinCheck(body: string): number {
  const sum = [...body]
    .reverse()
    .reduce((total, digit, rank) => total + Number(digit) * (rank % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10;
}

function setC(digit: number): string {
  return [...(SET_A[digit] ?? '')].map((module) => (module === '1' ? '0' : '1')).join('');
}

function setB(digit: number): string {
  return [...setC(digit)].reverse().join('');
}

function darkRuns(modules: string): readonly Bar[] {
  return [...modules.matchAll(/1+/gu)].map(({ 0: run, index }) => ({
    start: index,
    width: run.length,
  }));
}
