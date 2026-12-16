import { skuFrom } from '../../data/article-name';
import { isPieceCount } from '../../data/stock-pieces';

/** Une ligne collée qu'on ne sait pas lire, et pourquoi. */
export interface UnreadableRow {
  /** Son rang dans le texte collé, à partir de 1. */
  readonly row: number;
  readonly text: string;
  readonly why: string;
}

export interface PastedSales {
  /** Une ligne par référence : deux lignes de la même s'additionnent. */
  readonly lines: readonly { readonly sku: string; readonly quantity: number }[];
  readonly unreadable: readonly UnreadableRow[];
  /** Les codes-barres dont on ne sait pas encore l'article. */
  readonly toSearch: readonly string[];
}

/** Ce que le serveur a dit d'un code-barres ; `null` : aucun article ne le porte. */
export type KnownCodes = ReadonlyMap<string, string | null>;

/** Un code-barres de fabricant (GTIN) : 8, 12, 13 ou 14 chiffres. */
const BARCODE = /^(?:\d{8}|\d{12,14})$/u;

/** « 3 », « 1 250 », « 3,00 » comme un tableur l'écrit. */
const QUANTITY = /^\d+(?:[.,]0+)?$/u;

/**
 * Lit « référence ; quantité », une vente par ligne. Un tableur colle une
 * tabulation entre ses colonnes ; un fichier CSV, un point-virgule. Une ligne
 * illisible se montre : elle n'est ni devinée, ni oubliée.
 *
 * La référence peut être un code-barres : ceux que `codes` ne connaît pas
 * encore sont rendus dans `toSearch`, et leur ligne attend.
 */
export function readPastedSales(text: string, codes: KnownCodes = new Map()): PastedSales {
  const sold = new Map<string, number>();
  const unreadable: UnreadableRow[] = [];
  const toSearch = new Set<string>();
  text.split(/\r\n|\r|\n/u).forEach((raw, index) => {
    if (raw.trim() === '') {
      return;
    }
    const cells = raw.split(/[;\t]/u).map((cell) => cell.trim().replace(/^"(.*)"$/u, '$1'));
    const [reference = '', amount = ''] = cells;
    const barcode = BARCODE.test(reference) ? reference : null;
    const sku = barcode === null ? skuFrom(reference) : (codes.get(barcode) ?? null);
    const quantity = quantityOf(amount);
    const why = reasonOf(cells, quantity) ?? referenceReason(barcode, sku, codes);
    if (why === null && barcode !== null && !codes.has(barcode)) {
      toSearch.add(barcode);
    } else if (why !== null || sku === null || quantity === null) {
      unreadable.push({ row: index + 1, text: raw.trim(), why: why ?? '' });
    } else {
      sold.set(sku, (sold.get(sku) ?? 0) + quantity);
    }
  });
  return {
    lines: [...sold].map(([sku, quantity]) => ({ sku, quantity })),
    unreadable,
    toSearch: [...toSearch],
  };
}

function quantityOf(text: string): number | null {
  const digits = text.replace(/\s/gu, '');
  return QUANTITY.test(digits) ? Number.parseInt(digits, 10) : null;
}

function referenceReason(
  barcode: string | null,
  sku: string | null,
  codes: KnownCodes,
): string | null {
  if (sku !== null || (barcode !== null && !codes.has(barcode))) {
    return null;
  }
  return barcode === null
    ? 'Ni une référence de la Folie Shop (elle commence par FS-), ni un code-barres.'
    : 'Aucun article ne porte ce code-barres.';
}

function reasonOf(cells: readonly string[], quantity: number | null): string | null {
  if (cells.length < 2) {
    return 'Il manque la quantité : séparez-la par un point-virgule ou une tabulation.';
  }
  if (cells.slice(2).some((cell) => cell !== '')) {
    return 'Trop de colonnes : gardez la référence et la quantité.';
  }
  if (quantity === null || quantity === 0 || !isPieceCount(quantity)) {
    return 'La quantité doit être un nombre entier, un ou plus.';
  }
  return null;
}
