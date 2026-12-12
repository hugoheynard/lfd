import { Injectable } from "@nestjs/common";

import { IssuerSettings } from "../../../../invoicing/channels/readings/index.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { ManualQuotePrefixMissingError } from "../domain/errors/manual-quote-errors.js";
import { ManualQuoteNumbering } from "../domain/ports/manual-quote.repository.js";
import { ManualQuoteNumber } from "../domain/value-objects/manual-quote-number.js";

/**
 * **Le numéro d'un devis libre** : le préfixe des factures de la société, lu
 * au canal du bloc `invoicing` (jamais sa table), puis le rang suivant de
 * `manual_quote_counter` par `INSERT … ON CONFLICT DO UPDATE … RETURNING`,
 * dont la ligne reste verrouillée jusqu'à la fin de la transaction : deux
 * devis concurrents d'une société prennent deux rangs, un échec rend le sien.
 */
@Injectable()
export class PrismaManualQuoteNumbering extends ManualQuoteNumbering {
  constructor(
    private readonly prisma: PrismaService,
    private readonly issuers: IssuerSettings,
  ) {
    super();
  }

  async next(legalEntityId: string, entityName: string, year: number): Promise<ManualQuoteNumber> {
    const [issuer] = await this.issuers.of([legalEntityId]);
    const prefix = issuer?.invoicePrefix ?? null;
    if (prefix === null) {
      throw new ManualQuotePrefixMissingError(entityName);
    }
    const row = await this.prisma.manualQuoteCounter.upsert({
      where: { legalEntityId_year: { legalEntityId, year } },
      create: { legalEntityId, year, lastRank: 1 },
      update: { lastRank: { increment: 1 } },
      select: { lastRank: true },
    });
    return ManualQuoteNumber.compose(prefix, year, row.lastRank);
  }
}
