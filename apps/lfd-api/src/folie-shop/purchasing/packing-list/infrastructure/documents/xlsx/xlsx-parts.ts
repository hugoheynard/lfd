import { Unzip, UnzipInflate, type UnzipFile } from "fflate";

import { UnreadablePackingListError } from "../../../domain/errors/packing-list-errors.js";
import { XLSX_LIMITS, damaged, tooBig } from "./xlsx-limits.js";

/** Les seules parties qu'on décompresse : le reste du classeur n'est jamais ouvert. */
const READ_PARTS =
  /^xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/iu;
const BINARY_WORKBOOK = "xl/workbook.bin";
const MACROS = "xl/vbaProject.bin";

/** Ce qu'on pousse à la fois dans la décompression : elle rend au plus mille fois autant. */
const STEP = 4_096;

/**
 * Les parties utiles d'un classeur, en texte, sous leur nom en minuscules. La
 * taille se compte à mesure que la décompression la rend : celle que l'archive
 * annonce peut mentir.
 *
 * @throws {UnreadablePackingListError} archive abîmée, trop grosse une fois ouverte, à macros, ou
 * qui n'est pas un classeur.
 */
export function workbookParts(bytes: Uint8Array): ReadonlyMap<string, string> {
  const reading = new PartsReading();
  const unzip = new Unzip((file) => {
    reading.open(file);
  });
  unzip.register(UnzipInflate);
  for (let offset = 0; offset < bytes.length; offset += STEP) {
    unzip.push(bytes.subarray(offset, offset + STEP), offset + STEP >= bytes.length);
  }
  return reading.finish();
}

class PartsReading {
  private readonly parts = new Map<string, string>();
  private readonly names = new Set<string>();
  private size = 0;
  private entries = 0;
  private opened = 0;

  open(file: UnzipFile): void {
    this.entries += 1;
    if (this.entries > XLSX_LIMITS.entries) {
      throw tooBig("le classeur contient trop d'éléments");
    }
    const name = file.name.replaceAll("\\", "/").replace(/^\/+/u, "");
    this.names.add(name);
    if (!READ_PARTS.test(name)) {
      return;
    }
    this.opened += 1;
    const chunks: Uint8Array[] = [];
    file.ondata = (error, chunk, final) => {
      if (error !== null) {
        throw error;
      }
      this.size += chunk.length;
      if (this.size > XLSX_LIMITS.bytes) {
        throw tooBig("une fois ouvert, le classeur est trop gros pour une liste de colisage");
      }
      chunks.push(chunk);
      if (final) {
        this.parts.set(name.toLowerCase(), new TextDecoder().decode(Buffer.concat(chunks)));
      }
    };
    file.start();
  }

  finish(): ReadonlyMap<string, string> {
    if (this.names.has(MACROS)) {
      throw new UnreadablePackingListError(
        "le classeur contient des macros. Enregistrez-le au format Classeur Excel (.xlsx), sans macros, puis déposez ce fichier.",
      );
    }
    if (this.names.has(BINARY_WORKBOOK)) {
      throw new UnreadablePackingListError(
        "c'est un classeur binaire (.xlsb). Enregistrez-le au format Classeur Excel (.xlsx), puis déposez ce fichier.",
      );
    }
    if (this.entries === 0 || this.parts.size < this.opened) {
      throw damaged();
    }
    if (!this.parts.has("xl/workbook.xml")) {
      throw new UnreadablePackingListError(
        "ce n'est pas un classeur Excel. Déposez la liste au format .xlsx ou CSV.",
      );
    }
    return this.parts;
  }
}
