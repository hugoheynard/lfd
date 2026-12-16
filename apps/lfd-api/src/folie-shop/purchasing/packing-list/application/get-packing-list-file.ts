import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ProductionDocumentStore } from "../../../../platform/storage/production-document-store.js";
import { PackingListNotFoundError } from "../domain/errors/packing-list-errors.js";
import { PackingListFilesReader } from "../domain/ports/packing-list-files.reader.js";
import {
  packingListFormatOf,
  type PackingListFormat,
} from "../domain/value-objects/packing-list-format.js";

export interface PackingListFile {
  readonly fileName: string;
  readonly bytes: Buffer;
  readonly format: PackingListFormat;
}

/** Le fichier d'origine d'une liste, remplacée ou non ; 404 hors de ce conteneur. */
export class GetPackingListFileQuery {
  constructor(
    readonly shipmentId: string,
    readonly packingListId: string,
  ) {}
}

@QueryHandler(GetPackingListFileQuery)
export class GetPackingListFileHandler implements IQueryHandler<
  GetPackingListFileQuery,
  PackingListFile
> {
  constructor(
    private readonly files: PackingListFilesReader,
    private readonly store: ProductionDocumentStore,
  ) {}

  async execute(query: GetPackingListFileQuery): Promise<PackingListFile> {
    const record = await this.files.one(query.shipmentId, query.packingListId);
    if (record === null) {
      throw new PackingListNotFoundError(query.packingListId);
    }
    const bytes = await this.store.read(record.storageKey);
    return { fileName: record.fileName, bytes, format: packingListFormatOf(bytes) };
  }
}
