import { Buffer } from "node:buffer";
import { inflateSync } from "node:zlib";

/**
 * **Les flux d'un PDF rendu par `pdfkit`, dépliés** — la lecture que la
 * preuve « par le contenu » compare (`plan-bloc-invoicing.md`, § 5.3).
 * Lecture volontairement naïve, suffisante pour ce que `pdfkit` écrit : des
 * objets `N 0 obj << … >> stream … endstream`, compressés en FlateDecode ou
 * non (même lecture que `dev-toolbox/invoicing/pdf-anatomy.mjs`).
 */

/** Ce qu'est un flux pour la preuve. */
export type PdfStreamKind = "image" | "other";

export interface PdfStream {
  /** Le numéro de l'objet qui porte le flux (`12 0 obj`). */
  readonly objectId: number;
  /** Le dictionnaire du flux, tel qu'écrit. */
  readonly dictionary: string;
  readonly kind: PdfStreamKind;
  /** Le contenu décompressé — ou brut, s'il n'est pas en FlateDecode. */
  readonly content: Buffer;
  /** Pour une image : largeur, hauteur, espace de couleur, profondeur, masque. */
  readonly imageShape: string | null;
  /** Le contenu ne se décompresse pas : la preuve n'en peut rien dire. */
  readonly unreadable: boolean;
}

const OBJECT_WITH_STREAM = /(\d+) (\d+) obj\s*<<((?:(?!endobj)[\s\S])*?)>>\s*stream\r?\n/gu;
const END_STREAM = /\r?\nendstream/u;
const DIRECT_LENGTH = /\/Length (\d+)\b(?!\s+\d+\s+R)/u;

interface StreamSpan {
  readonly objectId: number;
  readonly dictionary: string;
  readonly start: number;
  readonly end: number;
}

function streamSpans(raw: string): readonly StreamSpan[] {
  const spans: StreamSpan[] = [];
  for (const match of raw.matchAll(OBJECT_WITH_STREAM)) {
    const dictionary = match[3] ?? "";
    const start = match.index + match[0].length;
    const direct = DIRECT_LENGTH.exec(dictionary);
    const length = direct === null ? raw.slice(start).search(END_STREAM) : Number(direct[1]);
    if (length >= 0) {
      spans.push({ objectId: Number(match[1]), dictionary, start, end: start + length });
    }
  }
  return spans;
}

/** Les flux du fichier, dans l'ordre où il les écrit. */
export function pdfStreams(bytes: Buffer): readonly PdfStream[] {
  const raw = bytes.toString("latin1");
  return streamSpans(raw).map((span) =>
    streamOf(span, Buffer.from(raw.slice(span.start, span.end), "latin1")),
  );
}

/**
 * **Le squelette du fichier** : tout ce qui n'est pas le contenu d'un flux
 * — dictionnaires, informations du document, trailer —, sans ce qu'une
 * autre compression déplace (les longueurs `/Length`, la table des renvois
 * et son adresse). Deux rendus du même corps ont le même squelette.
 */
export function pdfSkeleton(bytes: Buffer): string {
  const raw = bytes.toString("latin1");
  let skeleton = "";
  let cursor = 0;
  for (const span of streamSpans(raw)) {
    skeleton += `${raw.slice(cursor, span.start)}<flux>`;
    cursor = span.end;
  }
  return `${skeleton}${raw.slice(cursor)}`
    .replace(/\/Length \d+/gu, "/Length _")
    .replace(/\nxref\n[\s\S]*?(?=\ntrailer)/u, "\nxref _")
    .replace(/startxref\s+\d+/u, "startxref _");
}

function streamOf({ objectId, dictionary }: StreamSpan, encoded: Buffer): PdfStream {
  const isImage = /\/Subtype\s*\/Image\b/u.test(dictionary);
  const decoded = decode(dictionary, encoded);
  return {
    objectId,
    dictionary,
    kind: isImage ? "image" : "other",
    content: decoded ?? encoded,
    imageShape: isImage ? imageShapeOf(dictionary) : null,
    unreadable: decoded === null,
  };
}

function decode(dictionary: string, encoded: Buffer): Buffer | null {
  if (!/\/FlateDecode/u.test(dictionary)) {
    return encoded;
  }
  try {
    return inflateSync(encoded);
  } catch {
    return null;
  }
}

/** Ce qui fixe la place et le mode d'une image : un logo de même forme ne déplace rien. */
function imageShapeOf(dictionary: string): string {
  const value = (key: string): string =>
    new RegExp(`/${key}\\s*(\\[[^\\]]*\\]|/?[\\w.]+(?:\\s+\\d+\\s+R)?)`, "u").exec(
      dictionary,
    )?.[1] ?? "-";
  const masked = /\/SMask\b/u.test(dictionary) ? "masque" : "sans masque";
  return [
    `${value("Width")}×${value("Height")}`,
    value("ColorSpace"),
    `${value("BitsPerComponent")} bits`,
    masked,
  ].join(" · ");
}
