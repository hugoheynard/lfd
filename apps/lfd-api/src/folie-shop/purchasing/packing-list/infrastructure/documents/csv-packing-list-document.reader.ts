import { Injectable } from "@nestjs/common";

import { decodeCsv, parseCsv } from "../../../../../platform/csv/csv-table.js";
import { UnreadablePackingListError } from "../../domain/errors/packing-list-errors.js";
import {
  PackingListDocumentReader,
  type PackingListDocument,
} from "../../domain/ports/packing-list-document.reader.js";

/** Un CSV n'a qu'un tableau : ni feuilles, ni fusions, ni cellules douteuses. */
@Injectable()
export class CsvPackingListDocumentReader extends PackingListDocumentReader {
  read(bytes: Buffer): Promise<PackingListDocument> {
    const { records, unterminated } = parseCsv(decodeCsv(bytes));
    if (unterminated) {
      return Promise.reject(
        new UnreadablePackingListError(
          "un guillemet ouvert ne se referme pas. Réenregistrez le fichier en CSV depuis un tableur.",
        ),
      );
    }
    return Promise.resolve({ format: "csv", sheets: [], sheet: null, records });
  }
}
