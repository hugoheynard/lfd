import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";

import { pdfSkeleton, pdfStreams, type PdfStream } from "./pdf-streams.js";

/**
 * **La preuve qu'un rendu redonne un PDF de référence** — l'outil de test
 * de la fixture v2 (`invoice-v2-fixture.spec.ts`), hérité de la preuve de la
 * conversion des pièces v1 (`le-bloc-invoicing.md`, § 5.1), à deux niveaux :
 *
 * 1. `sha` — le rendu a l'empreinte exacte du document archivé ;
 * 2. `contenu` — l'empreinte diffère, mais chaque flux décompressé est
 *    identique (dessin des pages, polices, XML Factur-X, XMP), à la seule
 *    exception des données d'une image de même forme (le logo remplacé par
 *    un autre de mêmes dimensions et de même mode). La compression des flux
 *    n'entre pas dans la comparaison : on compare ce qu'ils contiennent.
 *
 * Hors des flux, le squelette du fichier (dictionnaires, informations du
 * document, trailer) doit être identique aux longueurs et renvois près.
 *
 * Toute autre différence est un échec, nommé par sa première occurrence ;
 * une image de forme différente, ajoutée ou retirée est « logo changé ».
 */
export type PdfProof =
  | { readonly proven: true; readonly level: "sha"; readonly differingImages: 0 }
  | { readonly proven: true; readonly level: "contenu"; readonly differingImages: number }
  | { readonly proven: false; readonly logoChanged: boolean; readonly firstDifference: string };

export function sha256Of(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Compare le rendu au PDF de référence `archived`, d'empreinte `archivedSha256`. */
export function provePdf(archived: Buffer, archivedSha256: string, rendered: Buffer): PdfProof {
  if (sha256Of(rendered) === archivedSha256) {
    return { proven: true, level: "sha", differingImages: 0 };
  }
  const archivedStreams = pdfStreams(archived);
  const renderedStreams = pdfStreams(rendered);
  const logo = logoChangeOf(archivedStreams, renderedStreams);
  if (logo !== null) {
    return failure(logo, true);
  }
  const skeletons = [pdfSkeleton(archived), pdfSkeleton(rendered)] as const;
  if (skeletons[0] !== skeletons[1]) {
    const [left, right] = skeletons.map((one) => Buffer.from(one, "latin1"));
    return failure(
      `hors des flux : ${firstDifferenceOf(left ?? Buffer.alloc(0), right ?? Buffer.alloc(0))}`,
    );
  }
  return proveByContent(archivedStreams, renderedStreams);
}

/** Une image ajoutée, retirée, ou d'une autre forme : le texte a pu bouger. */
function logoChangeOf(
  archived: readonly PdfStream[],
  rendered: readonly PdfStream[],
): string | null {
  const shapes = (streams: readonly PdfStream[]): readonly string[] =>
    streams.filter((stream) => stream.kind === "image").map((stream) => stream.imageShape ?? "-");
  const [before, after] = [shapes(archived), shapes(rendered)];
  if (before.length !== after.length) {
    return `logo changé : ${String(before.length)} image(s) archivée(s), ${String(after.length)} rendue(s)`;
  }
  const at = before.findIndex((shape, index) => shape !== after[index]);
  return at < 0 ? null : `logo changé : ${before[at] ?? "-"} archivé, ${after[at] ?? "-"} rendu`;
}

function failure(firstDifference: string, logoChanged = false): PdfProof {
  return { proven: false, logoChanged, firstDifference };
}

function proveByContent(archived: readonly PdfStream[], rendered: readonly PdfStream[]): PdfProof {
  if (archived.length !== rendered.length) {
    return failure(`${String(archived.length)} flux archivés, ${String(rendered.length)} rendus`);
  }
  let differingImages = 0;
  for (const [index, left] of archived.entries()) {
    const right = rendered[index];
    if (right === undefined) {
      return failure(`flux ${String(index + 1)} absent du rendu`);
    }
    const verdict = compareStream(index, left, right);
    if (verdict === "image") {
      differingImages += 1;
    } else if (verdict !== "same") {
      return verdict;
    }
  }
  return { proven: true, level: "contenu", differingImages };
}

function compareStream(
  index: number,
  left: PdfStream,
  right: PdfStream,
): "same" | "image" | PdfProof {
  const name = `flux ${String(index + 1)}`;
  if (left.unreadable || right.unreadable) {
    return failure(`${name} illisible`);
  }
  if (left.kind !== right.kind) {
    return failure(`${name} : une image d'un côté, un autre flux de l'autre`);
  }
  if (left.content.equals(right.content)) {
    return "same";
  }
  if (left.kind === "image") {
    return "image";
  }
  return failure(`${name} : ${firstDifferenceOf(left.content, right.content)}`);
}

/** La première différence entre deux flux, avec un peu de texte autour. */
function firstDifferenceOf(left: Buffer, right: Buffer): string {
  let at = 0;
  while (at < left.length && at < right.length && left[at] === right[at]) {
    at += 1;
  }
  const around = (bytes: Buffer): string =>
    JSON.stringify(bytes.subarray(Math.max(0, at - 40), at + 40).toString("latin1"));
  return `octet ${String(at)} — archivé ${around(left)}, rendu ${around(right)}`;
}
