import { Global, Module } from "@nestjs/common";

import { AdminIssuedPiecesController } from "./invoice/http/admin-issued-pieces.controller.js";
import { AdminInvoiceIssuerController } from "./issuer/http/admin-invoice-issuer.controller.js";
import {
  V1_CONVERSION_CONTROLLERS,
  V1_CONVERSION_PROVIDERS,
} from "./invoice/legacy-v1/conversion/v1-conversion.providers.js";
import {
  INVOICING_HANDLERS,
  INVOICING_PORTS,
  INVOICING_CHANNEL_EXPORTS,
  INVOICING_CHANNEL_PORTS,
} from "./invoicing.providers.js";

import { BuyerFormInvoices } from "./channels/readings/buyer-form-invoices.js";
import { EntityYearInvoices } from "./channels/readings/entity-year-invoices.js";
import { InvoiceDownloads } from "./channels/readings/invoice-downloads.js";
import { InvoiceById } from "./channels/readings/invoice-by-id.js";
import { InvoiceHeaders } from "./channels/readings/invoice-headers.js";
import { InvoiceRecap } from "./channels/readings/invoice-recap.js";
import { IssuedCreditNotes } from "./channels/readings/issued-credit-notes.js";
import { IssuerSettings } from "./channels/readings/issuer-settings.js";
import { IssuanceReadiness } from "./channels/readings/issuance-readiness.js";
import { SellerIssuanceReadiness } from "./invoice/application/seller-issuance-readiness.js";
import { PayerInvoices } from "./channels/readings/payer-invoices.js";
import { TransferInvoiceCandidates } from "./channels/readings/transfer-invoice-candidates.js";
import { PrismaBuyerFormInvoices } from "./invoice/infrastructure/prisma-buyer-form-invoices.js";
import { PrismaInvoiceDownloads } from "./invoice/infrastructure/prisma-invoice-downloads.js";
import { PrismaEntityYearInvoices } from "./invoice/infrastructure/prisma-entity-year-invoices.js";
import { PrismaInvoiceById } from "./invoice/infrastructure/prisma-invoice-by-id.js";
import { PrismaInvoiceHeaders } from "./invoice/infrastructure/prisma-invoice-headers.js";
import { PrismaInvoiceRecap } from "./invoice/infrastructure/prisma-invoice-recap.js";
import { PrismaIssuedCreditNotes } from "./invoice/infrastructure/prisma-issued-credit-notes.js";
import { PrismaIssuerSettings } from "./invoice/infrastructure/prisma-issuer-settings.js";
import { PrismaPayerInvoices } from "./invoice/infrastructure/prisma-payer-invoices.js";
import { PrismaTransferInvoiceCandidates } from "./invoice/infrastructure/prisma-transfer-invoice-candidates.js";

/**
 * **Le bloc `invoicing`** — émet les factures et les avoirs pour qui les
 * demande, sans métier propre : une seule suite de numéros par société
 * émettrice, quelle que soit l'application qui vend
 * (`documentation/comptabilite/facturation/le-bloc-invoicing.md`, § 1).
 *
 * **Global**, comme `mail` et `legal-entities` : un bloc métier n'a le droit
 * d'importer que le canal (`invoicing/channels/`), jamais ce module ; la
 * racine de composition l'importe une fois, et les ports du canal se
 * résolvent partout.
 *
 * Il sert ses lectures nommées (`channels/readings/`), émet, rend, et tient
 * les réglages de l'émetteur et leurs routes. Il n'exporte que les ports de
 * son canal (`INVOICING_CHANNEL_EXPORTS`).
 */
const READINGS = [
  { provide: InvoiceById, useClass: PrismaInvoiceById },
  { provide: InvoiceHeaders, useClass: PrismaInvoiceHeaders },
  { provide: PayerInvoices, useClass: PrismaPayerInvoices },
  { provide: EntityYearInvoices, useClass: PrismaEntityYearInvoices },
  { provide: InvoiceDownloads, useClass: PrismaInvoiceDownloads },
  { provide: InvoiceRecap, useClass: PrismaInvoiceRecap },
  { provide: IssuedCreditNotes, useClass: PrismaIssuedCreditNotes },
  { provide: IssuerSettings, useClass: PrismaIssuerSettings },
  { provide: IssuanceReadiness, useClass: SellerIssuanceReadiness },
  { provide: BuyerFormInvoices, useClass: PrismaBuyerFormInvoices },
  { provide: TransferInvoiceCandidates, useClass: PrismaTransferInvoiceCandidates },
];

@Global()
@Module({
  controllers: [
    AdminInvoiceIssuerController,
    AdminIssuedPiecesController,
    ...V1_CONVERSION_CONTROLLERS,
  ],
  providers: [
    ...READINGS,
    ...INVOICING_PORTS,
    ...INVOICING_HANDLERS,
    ...INVOICING_CHANNEL_PORTS,
    ...V1_CONVERSION_PROVIDERS,
  ],
  exports: [...READINGS.map((reading) => reading.provide), ...INVOICING_CHANNEL_EXPORTS],
})
export class InvoicingModule {}
