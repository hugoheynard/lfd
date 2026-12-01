import { putOnOneLine } from "../../../../../platform/pdf/paper-one-line.js";
import { LEFT, MM, WIDTH, type Doc } from "../../../../../platform/pdf/paper-pdf-kit.js";

/** L'écart sous la ligne, avant ce qui la suit. */
const LINE_ADVANCE = 5 * MM;

/**
 * **La référence de commande du client, sous notre numéro**, sur la feuille
 * d'une commande (plan
 * `reference-de-commande-du-client.md`, § 4) : la phrase de
 * `externalOrderNumberLine`, sur une ligne de toute la largeur, jamais
 * coupée — elle rapetisse plutôt que de passer la marge. Rend le `y` de ce
 * qui suit : `y` inchangé sans référence, et le papier garde son dessin
 * d'avant.
 */
export function drawExternalOrderNumber(
  doc: Doc,
  line: string | null,
  y: number,
  size: number,
): number {
  if (line === null) {
    return y;
  }
  putOnOneLine(doc, line, LEFT, y, { size, width: WIDTH });
  return y + LINE_ADVANCE;
}
