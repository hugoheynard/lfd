import { type Doc, LEFT, MM, put, REGULAR, WIDTH } from "../../../../platform/pdf/paper-pdf-kit.js";
import { money, saleQuantityText } from "../../../orders/domain/services/order-sheet-pdf-format.js";
import {
  substitutionCeilingSentence,
  substitutionPhrase,
} from "../../../orders/supplement/domain/services/substitution-ceiling-wording.js";
import { noteAdjustmentSentences, type NoteAdjustmentHeading } from "./note-adjustment-heading.js";
import type { ReplacingMention } from "./substitution-mentions.js";
import type { UndeliveredLine } from "./undelivered-lines.js";

/**
 * **« Non livré : … » sous le tableau du BL** (Hugo, 2026-11-03) : le papier
 * n'imprime que les lignes remises, et dit en une phrase ce qui ne l'est pas.
 * Les grammes d'un article au poids s'écrivent comme dans le tableau.
 */

const SIZE = 10;
const GAP = 3 * MM;

/**
 * « Non livré : 3 × Gros florentin lait, 250 g × Brioche. » — et, pour un
 * article remplacé (`le-pointage-et-les-rattrapages.md`, partie 7),
 * « 2 × Baguette tradition — remplacée par 2 × Pain de campagne (BL CMD-1050-1) ».
 * Le bon d'un complément de remplacement dit, lui, « En remplacement de
 * 2 × Baguette tradition (CMD-1042). » — et, quand il remplace plusieurs
 * articles, chacun avec SON remplaçant : « En remplacement de 3 × Croissant
 * par 2 × Brioche (CMD-1042), 2 × Pain aux raisins par 2 × Chausson
 * (CMD-1042). ». Quand le complément a été ramené au prix commandé, la
 * remise de plafond suit, pour tout le complément : « Remplacement de
 * 3 × Croissant, 2 × Pain aux raisins (CMD-1042) — ramené au prix commandé :
 * − 1,20 € HT » (`plan-prix-du-remplacement.md`, § 2.3 bis). Des articles
 * partis sur un complément de geste commercial ne sont pas « non livrés » :
 * « En geste commercial : 50 × Pain sandwich, voir ORD-788. ». `null` sans
 * rien à dire.
 */
export function undeliveredSentence(
  lines: readonly UndeliveredLine[],
  replacing: readonly ReplacingMention[] = [],
  replacingCeilingCents: number | null = null,
): string | null {
  const sentences = [
    missingSentence(lines.filter((line) => line.gestureOrderNumber === undefined)),
    gesturedSentence(lines),
    replacingSentence(replacing),
    ceilingSentence(replacing, replacingCeilingCents),
  ].filter((sentence): sentence is string => sentence !== null);
  return sentences.length === 0 ? null : sentences.join("\n");
}

function missingSentence(lines: readonly UndeliveredLine[]): string | null {
  if (lines.length === 0) {
    return null;
  }
  const items = lines.map((line) => {
    const item = `${saleQuantityText(line.quantity, line.saleUnit)} × ${line.productName}`;
    const replacements = (line.replacedBy ?? []).map(
      (by) =>
        `${saleQuantityText(by.quantity, by.saleUnit)} × ${by.productName}` +
        (by.noteNumber === null ? "" : ` (BL ${by.noteNumber})`),
    );
    return replacements.length === 0 ? item : `${item} — remplacée par ${replacements.join(", ")}`;
  });
  return `Non livré : ${items.join(", ")}.`;
}

/** Les articles partis sous un geste commercial, sur le bon d'une autre commande. */
function gesturedSentence(lines: readonly UndeliveredLine[]): string | null {
  const items = lines.flatMap((line) =>
    line.gestureOrderNumber === undefined
      ? []
      : [
          `${saleQuantityText(line.quantity, line.saleUnit)} × ${line.productName}, ` +
            `voir ${line.gestureOrderNumber}`,
        ],
  );
  return items.length === 0 ? null : `En geste commercial : ${items.join(" ; ")}.`;
}

function replacingSentence(replacing: readonly ReplacingMention[]): string | null {
  if (replacing.length === 0) {
    return null;
  }
  const paired = replacing.length > 1;
  const items = replacing.map((one) => {
    const replaced = `${saleQuantityText(one.quantity, one.saleUnit)} × ${one.productName}`;
    const by = one.replacement;
    const named =
      paired && by !== undefined
        ? `${replaced} par ${saleQuantityText(by.quantity, by.saleUnit)} × ${by.productName}`
        : replaced;
    return `${named} (${one.originOrderNumber})`;
  });
  return `En remplacement de ${items.join(", ")}.`;
}

/** La remise de plafond du complément, nommant tous les articles remplacés et leur commande. */
function ceilingSentence(
  replacing: readonly ReplacingMention[],
  cents: number | null,
): string | null {
  const [first] = replacing;
  if (first === undefined || cents === null || cents <= 0) {
    return null;
  }
  const phrase = substitutionPhrase(replacing, first.originOrderNumber);
  return `${substitutionCeilingSentence(phrase, money(-cents))}.`;
}

/** La hauteur que la mention prendra, pour que le tableau la garde sur sa page. */
export function undeliveredSpace(
  doc: Doc,
  lines: readonly UndeliveredLine[],
  replacing: readonly ReplacingMention[] = [],
  replacingCeilingCents: number | null = null,
): number {
  const sentence = undeliveredSentence(lines, replacing, replacingCeilingCents);
  if (sentence === null) {
    return 0;
  }
  return GAP + doc.font(REGULAR).fontSize(SIZE).heightOfString(sentence, { width: WIDTH });
}

/** La mention, sous le tableau ; rend l'ordonnée sous elle (inchangée sans manque). */
export function undeliveredMention(
  doc: Doc,
  lines: readonly UndeliveredLine[],
  top: number,
  replacing: readonly ReplacingMention[] = [],
  replacingCeilingCents: number | null = null,
): number {
  const sentence = undeliveredSentence(lines, replacing, replacingCeilingCents);
  if (sentence === null) {
    return top;
  }
  put(doc, sentence, LEFT, top + GAP, { size: SIZE, width: WIDTH });
  return doc.y;
}

/**
 * La tête d'un rattrapage, sous l'en-tête du bon (`noteAdjustmentSentences`) ;
 * rend l'ordonnée sous elle (inchangée sans rien à dire).
 */
export function adjustmentHeadingMention(
  doc: Doc,
  heading: NoteAdjustmentHeading | undefined,
  top: number,
): number {
  const sentences = noteAdjustmentSentences(heading);
  if (sentences.length === 0) {
    return top;
  }
  put(doc, sentences.join("\n"), LEFT, top + GAP, { size: SIZE, width: WIDTH });
  return doc.y;
}
