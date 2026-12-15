import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  PackingListFilesReader,
  type PackingListFileRecord,
} from "../domain/ports/packing-list-files.reader.js";

/** Le conteneur est dans le `where` : une liste d'un autre conteneur n'existe pas ici. */
@Injectable()
export class PrismaPackingListFilesReader extends PackingListFilesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  one(shipmentId: string, packingListId: string): Promise<PackingListFileRecord | null> {
    return this.prisma.folieShopPackingList.findFirst({
      where: { id: packingListId, shipmentId },
      select: { fileName: true, storageKey: true },
    });
  }
}
