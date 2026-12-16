import { Injectable } from "@nestjs/common";

import { UnreadablePackingListError } from "../../domain/errors/packing-list-errors.js";
import {
  PackingListDocumentReader,
  type PackingListDocument,
} from "../../domain/ports/packing-list-document.reader.js";
import {
  PACKING_LIST_MAX_BYTES,
  packingListFormatOf,
  type PackingListFormat,
} from "../../domain/value-objects/packing-list-format.js";
import { CsvPackingListDocumentReader } from "./csv-packing-list-document.reader.js";
import { XlsxPackingListDocumentReader } from "./xlsx-packing-list-document.reader.js";

/** La tête d'un fichier Office d'avant 2007, et de l'enveloppe d'un classeur chiffré. */
const COMPOUND_FILE_HEAD = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
/** Le flux qui porte un classeur protégé par mot de passe, dans cette enveloppe. */
const ENCRYPTED_STREAM = Buffer.from("EncryptedPackage", "utf16le");

/** Reconnaît le format au contenu, borne la taille, et passe la main au lecteur du format. */
@Injectable()
export class SniffedPackingListDocumentReader extends PackingListDocumentReader {
  private readonly readers: Readonly<Record<PackingListFormat, PackingListDocumentReader>>;

  constructor(csv: CsvPackingListDocumentReader, xlsx: XlsxPackingListDocumentReader) {
    super();
    this.readers = { csv, xlsx };
  }

  async read(bytes: Buffer, sheet: string | null): Promise<PackingListDocument> {
    const format = packingListFormatOf(bytes);
    assertNotCompound(bytes);
    const max = PACKING_LIST_MAX_BYTES[format];
    if (bytes.length === 0 || bytes.length > max) {
      throw new UnreadablePackingListError(
        `le fichier est vide ou dépasse ${max / PACKING_LIST_MAX_BYTES.csv} Mo.`,
      );
    }
    return this.readers[format].read(bytes, sheet);
  }
}

function assertNotCompound(bytes: Buffer): void {
  if (!bytes.subarray(0, COMPOUND_FILE_HEAD.length).equals(COMPOUND_FILE_HEAD)) {
    return;
  }
  throw new UnreadablePackingListError(
    bytes.includes(ENCRYPTED_STREAM)
      ? "le classeur est protégé par un mot de passe. Ouvrez-le dans Excel, retirez le mot de passe (Fichier, Informations, Protéger le classeur), enregistrez, puis déposez-le de nouveau."
      : "c'est un classeur de l'ancien format Excel (.xls). Ouvrez-le dans Excel, enregistrez-le au format Classeur Excel (.xlsx), puis déposez ce fichier.",
  );
}
