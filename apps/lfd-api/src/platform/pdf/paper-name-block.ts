import { BOLD, type Doc, MM, put } from "./paper-pdf-kit.js";

/** Le nom d'un bloc, sa seconde ligne, et la place qu'il a. */
export interface NameBlock {
  readonly name: string;
  readonly second: string | null;
  readonly x: number;
  readonly y: number;
  readonly width: number;
}

const NAME_SIZE = 13;
const SECOND_SIZE = 10;
/** Du haut du nom à la seconde ligne, pour un nom d'une ligne. */
const SECOND_DROP = 5.5 * MM;

/**
 * **Le nom d'un client en tête d'un bloc, et la ligne dessous.** Un nom long
 * (« principal - sous-compte ») passe sur plusieurs lignes dans sa colonne, et
 * pousse la suite ; un nom d'une ligne se rend au point près comme sans lui.
 * Rend ce que le nom ajoute à la hauteur d'un bloc d'une ligne, `0` d'ordinaire.
 */
export function putNameBlock(doc: Doc, block: NameBlock): number {
  const { name, second, x, y, width } = block;
  put(doc, name, x, y, { size: NAME_SIZE, bold: true, width });
  doc.font(BOLD).fontSize(NAME_SIZE);
  const extra = doc.heightOfString(name, { width }) - doc.currentLineHeight(true);
  const added = Math.max(0, extra);
  if (second !== null) {
    put(doc, second, x, y + SECOND_DROP + added, { size: SECOND_SIZE, width });
  }
  return added;
}
