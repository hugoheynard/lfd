// **Ouvrir un PDF pour montrer en quoi deux factures diffèrent** — la moitié
// pure de `pnpm tool invoicing:compare` (plan
// `documentation/comptabilite/facturation/plan-bloc-invoicing.md`, § 9.1).
//
// Deux PDF qui diffèrent d'un octet ne disent rien à l'œil : leurs flux sont
// compressés, et le XML Factur-X est une pièce jointe compressée elle aussi.
// On les déplie donc : chaque flux décompressé (le dessin des pages, en
// opérateurs texte lisibles), le squelette du fichier sans ses flux (les
// dictionnaires, le XMP, les métadonnées), et le XML Factur-X, une balise par
// ligne. Une différence se lit alors comme un diff de texte.
//
// Lecture volontairement naïve, suffisante pour ce que `pdfkit` écrit : des
// objets `N 0 obj << … >> stream … endstream`, compressés en FlateDecode ou
// non. Un flux qu'on ne sait pas décompresser est rendu tel quel, en hexa.

import { inflateSync } from "node:zlib";

const OBJECT_WITH_STREAM = /(\d+) (\d+) obj\s*<<((?:(?!endobj)[\s\S])*?)>>\s*stream\r?\n/gu;
const END_STREAM = /\r?\nendstream/u;

/**
 * Les flux du PDF, dans l'ordre du fichier : leur objet, leur dictionnaire, et
 * leur contenu décompressé (`text`) — tel quel si le filtre n'est pas lu.
 */
export function pdfStreams(bytes) {
  const raw = Buffer.from(bytes).toString("latin1");
  const streams = [];
  for (const match of raw.matchAll(OBJECT_WITH_STREAM)) {
    const start = match.index + match[0].length;
    const end = streamLength(match[3]) ?? raw.slice(start).search(END_STREAM);
    if (end < 0) continue;
    const content = Buffer.from(raw.slice(start, start + end), "latin1");
    streams.push({
      object: `${match[1]} ${match[2]}`,
      dictionary: match[3].trim(),
      start,
      end: start + end,
      text: decode(match[3], content),
    });
  }
  return streams;
}

/** La longueur directe du flux (`/Length 1234`), ou `null` si elle est indirecte. */
function streamLength(dictionary) {
  const direct = /\/Length (\d+)\b(?!\s+\d+\s+R)/u.exec(dictionary);
  return direct === null ? null : Number(direct[1]);
}

/** Le contenu d'un flux, décompressé s'il est en FlateDecode. */
function decode(dictionary, content) {
  if (!/\/FlateDecode/u.test(dictionary)) {
    return content.toString("latin1");
  }
  try {
    return inflateSync(content).toString("latin1");
  } catch {
    return `<flux illisible, ${content.length} octets : ${content.toString("hex").slice(0, 200)}…>`;
  }
}

/** Le fichier sans le contenu de ses flux : dictionnaires, XMP en clair, trailer. */
export function pdfSkeleton(bytes) {
  const raw = Buffer.from(bytes).toString("latin1");
  const streams = pdfStreams(bytes);
  let skeleton = "";
  let cursor = 0;
  for (const stream of streams) {
    skeleton += raw.slice(cursor, stream.start);
    skeleton += `<flux de l'objet ${stream.object}, ${stream.end - stream.start} octets>`;
    cursor = stream.end;
  }
  return skeleton + raw.slice(cursor);
}

/** Le XML Factur-X joint, une balise par ligne ; `null` si la pièce n'en porte pas. */
export function facturXml(bytes) {
  const xml = pdfStreams(bytes).find((stream) => stream.text.trimStart().startsWith("<?xml"));
  if (xml === undefined || !/CrossIndustryInvoice/u.test(xml.text)) {
    return null;
  }
  return Buffer.from(xml.text, "latin1").toString("utf8").replace(/></gu, ">\n<");
}

/**
 * Les vues d'un PDF à comparer, par nom de fichier : le squelette, le XML
 * Factur-X s'il existe, et chaque flux décompressé, numéroté dans l'ordre.
 */
export function pdfViews(bytes) {
  const views = { "skeleton.txt": pdfSkeleton(bytes) };
  const xml = facturXml(bytes);
  if (xml !== null) {
    views["factur-x.xml"] = xml;
  }
  pdfStreams(bytes).forEach((stream, index) => {
    views[`stream-${String(index + 1).padStart(3, "0")}.txt`] = stream.text;
  });
  return views;
}

/** Les noms de vues dont le contenu diffère entre deux PDF (ou qui manquent d'un côté). */
export function differingViews(left, right) {
  const names = [...new Set([...Object.keys(left), ...Object.keys(right)])].sort();
  return names.filter((name) => left[name] !== right[name]);
}
