import type { V1ConversionJournalEntryView } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../../platform/database/prisma.service.js";
import { TechnicalError } from "../../../../../platform/shared/errors/app-error.js";
import {
  V1ConversionJournalReader,
  type V1ConversionJournalPage,
} from "../domain/ports/v1-conversion-journal.reader.js";

const LEVELS = ["sha", "contenu", "sans_document"] as const;

/** Le journal `invoice_body_conversion`, le plus récent d'abord, avec le numéro de chaque pièce. */
@Injectable()
export class PrismaV1ConversionJournalReader extends V1ConversionJournalReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async page(page: number, pageSize: number): Promise<V1ConversionJournalPage> {
    const [rows, total] = await Promise.all([
      this.prisma.invoiceBodyConversion.findMany({
        orderBy: [{ convertedAt: "desc" }, { invoiceId: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { invoice: { select: { number: true } } },
      }),
      this.prisma.invoiceBodyConversion.count(),
    ]);
    const entries = rows.map((row): V1ConversionJournalEntryView => ({
      invoiceId: row.invoiceId,
      number: row.invoice.number,
      proofLevel: levelOf(row.invoiceId, row.proofLevel),
      archivedSha256: row.archivedSha256,
      renderedSha256: row.renderedSha256,
      differingImages: row.differingImages,
      convertedAt: row.convertedAt.toISOString(),
    }));
    return { entries, total };
  }
}

/** Un niveau hors du CHECK : rien n'est affiché plutôt qu'une preuve devinée. */
class UnreadableConversionLevelError extends TechnicalError {
  constructor(invoiceId: string, level: string) {
    super(
      "accounting.invoice.v1_conversion_level_unreadable",
      `La conversion de la facture ${invoiceId} porte un niveau de preuve inconnu (${level}) : prévenir l'équipe technique.`,
    );
  }
}

function levelOf(invoiceId: string, raw: string): (typeof LEVELS)[number] {
  const level = LEVELS.find((known) => known === raw);
  if (level === undefined) {
    throw new UnreadableConversionLevelError(invoiceId, raw);
  }
  return level;
}
