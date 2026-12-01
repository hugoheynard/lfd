import { BOLD, type Doc, put, REGULAR } from "./paper-pdf-kit.js";

/** Le pas de la réduction : un quart de point, assez fin pour remplir la largeur. */
const SIZE_STEP = 0.25;

/**
 * **La taille à laquelle `text` tient sur une ligne de `width`** — `size` s'il
 * y tient, sinon la plus grande taille plus petite, au quart de point, où il
 * tient. La largeur d'un texte est proportionnelle à sa taille : la réduction
 * se calcule en une mesure, sans tâtonner, et rend la même taille pour les
 * mêmes entrées (le papier archivé reste au bit près).
 */
export function oneLineSize(
  doc: Doc,
  text: string,
  options: { readonly size: number; readonly width: number; readonly bold?: boolean },
): number {
  const measured = doc
    .font(options.bold === true ? BOLD : REGULAR)
    .fontSize(options.size)
    .widthOfString(text);
  if (measured <= options.width) {
    return options.size;
  }
  const fitted = (options.size * options.width) / measured;
  return Math.floor(fitted / SIZE_STEP) * SIZE_STEP;
}

/**
 * Pose `text` sur **une seule ligne** qui ne dépasse jamais `width` : une
 * donnée que le lecteur recopie caractère par caractère (une référence de
 * commande donnée par le client) ne se coupe pas, ne s'abrège pas et ne
 * déborde pas de la marge — elle rapetisse. Rend la taille posée.
 */
export function putOnOneLine(
  doc: Doc,
  text: string,
  x: number,
  y: number,
  options: { readonly size: number; readonly width: number; readonly bold?: boolean },
): number {
  const size = oneLineSize(doc, text, options);
  put(doc, text, x, y, { size, bold: options.bold === true });
  return size;
}
