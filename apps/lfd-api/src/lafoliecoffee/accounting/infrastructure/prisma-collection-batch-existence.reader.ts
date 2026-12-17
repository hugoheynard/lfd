import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { CollectionBatchExistenceReader } from "../domain/ports/collection-batch-existence.reader.js";

/** L'existence d'un lot, par sa clé primaire : l'identifiant seul est lu. */
@Injectable()
export class PrismaCollectionBatchExistenceReader extends CollectionBatchExistenceReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async exists(batchId: string): Promise<boolean> {
    const row = await this.prisma.collectionBatch.findUnique({
      where: { id: batchId },
      select: { id: true },
    });
    return row !== null;
  }
}
