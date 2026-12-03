import { Injectable } from "@nestjs/common";

import { EntitiesInService } from "../../../legal-entities/channels/readings/entities-in-service.js";
import { IssuerSettings } from "../../../invoicing/channels/readings/issuer-settings.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { InvoiceIssuersReader } from "../domain/ports/invoice-issuers.reader.js";
import type { InvoiceSellerFacts } from "../domain/services/invoice-issuance-blockers.js";
import { invoiceSellerFactsOf } from "../../../invoicing/invoice/domain/services/invoice-seller-composition.js";
import { loadEntitySettings } from "./entity-settings-rows.js";

/**
 * Les entités en service, lues au canal de la société, et leur facturation,
 * lue ici : les faits vendeur que juge `invoiceIssuanceBlockers`.
 */
@Injectable()
export class PrismaInvoiceIssuersReader extends InvoiceIssuersReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly issuerSettings: IssuerSettings,
    private readonly inService: EntitiesInService,
  ) {
    super();
  }

  async activeIssuers(): Promise<readonly InvoiceSellerFacts[]> {
    const identities = await this.inService.list();
    const settingsOf = await loadEntitySettings(
      this.prisma,
      this.issuerSettings,
      identities.map((identity) => identity.id),
    );
    return identities.map((identity) =>
      invoiceSellerFactsOf(identity, settingsOf(identity.id).issuer),
    );
  }
}
