import { Global, Module } from "@nestjs/common";

import { BuyerFormInvoices } from "./channels/readings/buyer-form-invoices.js";
import { EntityYearInvoices } from "./channels/readings/entity-year-invoices.js";
import { InvoiceById } from "./channels/readings/invoice-by-id.js";
import { InvoiceHeaders } from "./channels/readings/invoice-headers.js";
import { InvoiceRecap } from "./channels/readings/invoice-recap.js";
import { IssuedCreditNotes } from "./channels/readings/issued-credit-notes.js";
import { IssuerSettings } from "./channels/readings/issuer-settings.js";
import { PayerInvoices } from "./channels/readings/payer-invoices.js";
import { TransferInvoiceCandidates } from "./channels/readings/transfer-invoice-candidates.js";
import { PrismaBuyerFormInvoices } from "./invoice/infrastructure/prisma-buyer-form-invoices.js";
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
 * (`documentation/comptabilite/facturation/plan-bloc-invoicing.md`, § 2).
 *
 * **Global**, comme `mail` et `legal-entities` : un bloc métier n'a le droit
 * d'importer que le canal (`invoicing/channels/`), jamais ce module ; la
 * racine de composition l'importe une fois, et les ports du canal se
 * résolvent partout.
 *
 * Il sert aujourd'hui ses lectures nommées (`channels/readings/`) ;
 * l'émission, le rendu et les réglages de l'émetteur vivent encore dans
 * `lafoliecoffee/accounting/`.
 */
const READINGS = [
  { provide: InvoiceById, useClass: PrismaInvoiceById },
  { provide: InvoiceHeaders, useClass: PrismaInvoiceHeaders },
  { provide: PayerInvoices, useClass: PrismaPayerInvoices },
  { provide: EntityYearInvoices, useClass: PrismaEntityYearInvoices },
  { provide: InvoiceRecap, useClass: PrismaInvoiceRecap },
  { provide: IssuedCreditNotes, useClass: PrismaIssuedCreditNotes },
  { provide: IssuerSettings, useClass: PrismaIssuerSettings },
  { provide: BuyerFormInvoices, useClass: PrismaBuyerFormInvoices },
  { provide: TransferInvoiceCandidates, useClass: PrismaTransferInvoiceCandidates },
];

@Global()
@Module({
  providers: READINGS,
  exports: READINGS.map((reading) => reading.provide),
})
export class InvoicingModule {}
