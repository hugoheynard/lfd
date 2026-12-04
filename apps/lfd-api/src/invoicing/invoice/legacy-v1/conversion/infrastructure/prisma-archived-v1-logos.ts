import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../../platform/database/prisma.service.js";
import { CustomerDocumentStore } from "../../../../../platform/storage/customer-document-store.js";
import { archivedLogoOf, type ArchivedLogo } from "../archived-logo.js";
import { ArchivedV1Logos } from "../domain/ports/archived-v1-logos.js";

/**
 * Le logo d'origine d'une pièce : son PDF archivé, relu au stockage, dont
 * l'image du logo est ressortie (`archived-logo.ts`). Hors transaction : la
 * lecture du stockage est un appel sortant.
 */
@Injectable()
export class PrismaArchivedV1Logos extends ArchivedV1Logos {
  constructor(
    private readonly prisma: PrismaService,
    private readonly kept: CustomerDocumentStore,
  ) {
    super();
  }

  async logoOf(invoiceId: string): Promise<ArchivedLogo | null> {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
      select: { documentKey: true },
    });
    if (invoice?.documentKey === null || invoice?.documentKey === undefined) {
      return null;
    }
    const archived = await this.kept.readIfPresent(invoice.documentKey);
    return archived === null ? null : archivedLogoOf(archived);
  }
}
