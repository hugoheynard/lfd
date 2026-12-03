import { Buffer } from "node:buffer";
import { crc32, deflateSync } from "node:zlib";

import { pdfStreams, type PdfStream } from "./pdf-streams.js";

/**
 * **Le logo d'un document archivé, ressorti en fichier** (`plan-bloc-invoicing.md`,
 * § 5.3, « logo changé »). L'ancien fichier n'existe plus au stockage (la clé
 * du logo est unique, écrasée à chaque dépôt) : l'image est relue dans le PDF
 * archivé et réécrite en un fichier qu'on redépose sur la fiche de la
 * société, le temps de relancer la conversion.
 *
 * Aux mêmes dimensions et dans le même mode, pour que le rendu la place au
 * même endroit et que la preuve par le contenu l'absorbe :
 *
 * - une image JPEG est rendue telle quelle (ses octets sont le fichier) ;
 * - une image PNG sans transparence est écrite en PNG de même type de
 *   couleur, ses lignes reprises telles que le PDF les a filtrées ;
 * - une image PNG avec transparence (couleur et masque séparés par le
 *   rendu) est recomposée en PNG avec canal alpha.
 *
 * Une palette, un masque par couleur ou un entrelacement ne se ressortent
 * pas ici : la raison est rendue, l'image s'extrait à la main.
 */
export type ArchivedLogo =
  | { readonly kind: "file"; readonly extension: "png" | "jpg"; readonly bytes: Buffer }
  | { readonly kind: "none" }
  | { readonly kind: "unsupported"; readonly reason: string };

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const COLOR_TYPE_OF: Readonly<Record<string, { readonly plain: number; readonly alpha: number }>> =
  {
    DeviceGray: { plain: 0, alpha: 4 },
    DeviceRGB: { plain: 2, alpha: 6 },
  };
const CHANNELS_OF: Readonly<Record<string, number>> = { DeviceGray: 1, DeviceRGB: 3 };

/** Le seul logo du document : la première image qui n'est pas le masque d'une autre. */
export function archivedLogoOf(pdf: Buffer): ArchivedLogo {
  const streams = pdfStreams(pdf);
  const masks = new Set(
    streams.flatMap((stream) => {
      const id = /\/SMask\s+(\d+)\s+\d+\s+R/u.exec(stream.dictionary)?.[1];
      return id === undefined ? [] : [Number(id)];
    }),
  );
  const logo = streams.find((stream) => stream.kind === "image" && !masks.has(stream.objectId));
  if (logo === undefined) {
    return { kind: "none" };
  }
  if (/\/DCTDecode\b/u.test(logo.dictionary)) {
    return { kind: "file", extension: "jpg", bytes: logo.content };
  }
  return pngOf(logo, streams, pdf.toString("latin1"));
}

function pngOf(logo: PdfStream, streams: readonly PdfStream[], raw: string): ArchivedLogo {
  const dictionary = logo.dictionary;
  const width = numberOf(dictionary, "Width");
  const height = numberOf(dictionary, "Height");
  const bits = numberOf(dictionary, "BitsPerComponent");
  const space = /\/ColorSpace\s*\/(\w+)/u.exec(dictionary)?.[1] ?? "";
  const types = COLOR_TYPE_OF[space];
  const channels = CHANNELS_OF[space];
  if (/\/Mask\b|\/Indexed\b/u.test(dictionary) || types === undefined || channels === undefined) {
    return unsupported("palette, masque par couleur ou espace de couleur inconnu");
  }
  if (logo.unreadable || width === null || height === null || bits === null) {
    return unsupported("dictionnaire ou flux d'image illisible");
  }
  const maskId = /\/SMask\s+(\d+)\s+\d+\s+R/u.exec(dictionary)?.[1];
  if (maskId === undefined) {
    if (!/\/Predictor\s+15\b/u.test(decodeParmsOf(dictionary, raw))) {
      return unsupported("image entrelacée");
    }
    const header = { width, height, bits, colorType: types.plain };
    return { kind: "file", extension: "png", bytes: png(header, logo.content) };
  }
  const mask = streams.find((stream) => stream.objectId === Number(maskId));
  if (mask === undefined || mask.unreadable) {
    return unsupported("masque de transparence introuvable");
  }
  const rows = withAlpha(logo.content, mask.content, { width, height, channels });
  return {
    kind: "file",
    extension: "png",
    bytes: png({ width, height, bits: 8, colorType: types.alpha }, rows),
  };
}

/** Couleur et alpha entrelacés, une ligne PNG sans filtre (octet 0) par rangée. */
function withAlpha(
  color: Buffer,
  alpha: Buffer,
  shape: { readonly width: number; readonly height: number; readonly channels: number },
): Buffer {
  const { width, height, channels } = shape;
  const stride = width * (channels + 1) + 1;
  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixel = y * width + x;
      const at = y * stride + 1 + x * (channels + 1);
      color.copy(rows, at, pixel * channels, (pixel + 1) * channels);
      rows[at + channels] = alpha[pixel] ?? 0;
    }
  }
  return rows;
}

interface PngHeader {
  readonly width: number;
  readonly height: number;
  readonly bits: number;
  readonly colorType: number;
}

/** Un PNG minimal : en-tête, données (lignes déjà filtrées), fin. */
function png(header: PngHeader, filteredRows: Buffer): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(header.width, 0);
  ihdr.writeUInt32BE(header.height, 4);
  ihdr.writeUInt8(header.bits, 8);
  ihdr.writeUInt8(header.colorType, 9);
  return Buffer.concat([
    PNG_SIGNATURE,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(filteredRows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

/** Les paramètres de décodage, écrits en ligne ou dans un objet renvoyé (`/DecodeParms 12 0 R`). */
function decodeParmsOf(dictionary: string, raw: string): string {
  const id = /\/DecodeParms\s+(\d+)\s+\d+\s+R/u.exec(dictionary)?.[1];
  if (id === undefined) {
    return dictionary;
  }
  return new RegExp(`(?:^|\\s)${id} 0 obj\\s*<<([\\s\\S]*?)>>`, "u").exec(raw)?.[1] ?? "";
}

function numberOf(dictionary: string, key: string): number | null {
  const value = new RegExp(`/${key}\\s+(\\d+)\\b(?!\\s+\\d+\\s+R)`, "u").exec(dictionary)?.[1];
  return value === undefined ? null : Number(value);
}

function unsupported(reason: string): ArchivedLogo {
  return { kind: "unsupported", reason: `logo non ressorti (${reason}) : l'extraire à la main` };
}
