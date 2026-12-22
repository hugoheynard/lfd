import { Global, Module } from "@nestjs/common";

import { AdminIssuedPiecesController } from "./invoice/http/admin-issued-pieces.controller.js";
import { AdminInvoiceIssuerController } from "./issuer/http/admin-invoice-issuer.controller.js";
import {
  INVOICING_CARD_SUBJECT,
  INVOICING_HANDLERS,
  INVOICING_PORTS,
  INVOICING_CHANNEL_EXPORTS,
  INVOICING_CHANNEL_PORTS,
} from "./invoicing.providers.js";
import {
  CHORUS_STANDINGS_READING,
  TRANSMISSION_CONTROLLERS,
  TRANSMISSION_PROVIDERS,
} from "./transmission/transmission.providers.js";

import { EntityLedger } from "./channels/readings/entity-ledger.js";
import { EntityYearInvoices } from "./channels/readings/entity-year-invoices.js";
import { InvoiceDownloads } from "./channels/readings/invoice-downloads.js";
import { InvoiceById } from "./channels/readings/invoice-by-id.js";
import { InvoicedPayers } from "./channels/readings/invoiced-payers.js";
import { InvoiceHeaders } from "./channels/readings/invoice-headers.js";
import { InvoiceRecap } from "./channels/readings/invoice-recap.js";
import { InvoiceCardRetentions } from "./channels/readings/invoice-card-retentions.js";
import { InvoiceCardSettlements } from "./channels/readings/invoice-card-settlements.js";
import { InvoiceCardRetentionReading } from "./invoice/application/card-link/invoice-card-retention-reading.js";
import { InvoiceTransferSettlements } from "./channels/readings/invoice-transfer-settlements.js";
import { IssuedCreditNotes } from "./channels/readings/issued-credit-notes.js";
import { IssuerSettings } from "./channels/readings/issuer-settings.js";
import { IssuanceReadiness } from "./channels/readings/issuance-readiness.js";
import { SelectedInvoiceHeaders } from "./channels/readings/selected-invoice-headers.js";
import { SellerIssuanceReadiness } from "./invoice/application/seller-issuance-readiness.js";
import { PayerInvoices } from "./channels/readings/payer-invoices.js";
import { TransferInvoiceCandidates } from "./channels/readings/transfer-invoice-candidates.js";
import { PrismaInvoiceDownloads } from "./invoice/infrastructure/prisma-invoice-downloads.js";
import { PrismaEntityLedger } from "./invoice/infrastructure/prisma-entity-ledger.js";
import { PrismaEntityYearInvoices } from "./invoice/infrastructure/prisma-entity-year-invoices.js";
import { PrismaInvoiceById } from "./invoice/infrastructure/prisma-invoice-by-id.js";
import { PrismaInvoicedPayers } from "./invoice/infrastructure/prisma-invoiced-payers.js";
import { PrismaInvoiceHeaders } from "./invoice/infrastructure/prisma-invoice-headers.js";
import { PrismaInvoiceRecap } from "./invoice/infrastructure/prisma-invoice-recap.js";
import { PrismaInvoiceCardSettlements } from "./invoice/infrastructure/prisma-invoice-card-settlements.js";
import { PrismaInvoiceTransferSettlements } from "./invoice/infrastructure/prisma-invoice-transfer-settlements.js";
import { PrismaIssuedCreditNotes } from "./invoice/infrastructure/prisma-issued-credit-notes.js";
import { PrismaIssuerSettings } from "./invoice/infrastructure/prisma-issuer-settings.js";
import { PrismaPayerInvoices } from "./invoice/infrastructure/prisma-payer-invoices.js";
import { PrismaSelectedInvoiceHeaders } from "./invoice/infrastructure/prisma-selected-invoice-headers.js";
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
 * Il sert ses lectures nommées (`channels/readings/`), émet, rend, règle par
 * carte la facture que son lien encaisse (le sujet `invoice` de `payment`), tient
 * les réglages de l'émetteur et leurs routes, et transmet les factures
 * d'organisme public (le dépôt sur Chorus Pro, `transmission/`). Il n'exporte que les ports de
 * son canal (`INVOICING_CHANNEL_EXPORTS`).
 */
const READINGS = [
  { provide: InvoiceById, useClass: PrismaInvoiceById },
  { provide: InvoiceHeaders, useClass: PrismaInvoiceHeaders },
  { provide: SelectedInvoiceHeaders, useClass: PrismaSelectedInvoiceHeaders },
  { provide: PayerInvoices, useClass: PrismaPayerInvoices },
  { provide: EntityYearInvoices, useClass: PrismaEntityYearInvoices },
  { provide: EntityLedger, useClass: PrismaEntityLedger },
  { provide: InvoicedPayers, useClass: PrismaInvoicedPayers },
  { provide: InvoiceDownloads, useClass: PrismaInvoiceDownloads },
  { provide: InvoiceRecap, useClass: PrismaInvoiceRecap },
  { provide: IssuedCreditNotes, useClass: PrismaIssuedCreditNotes },
  { provide: IssuerSettings, useClass: PrismaIssuerSettings },
  { provide: IssuanceReadiness, useClass: SellerIssuanceReadiness },
  CHORUS_STANDINGS_READING,
  { provide: TransferInvoiceCandidates, useClass: PrismaTransferInvoiceCandidates },
  { provide: InvoiceTransferSettlements, useClass: PrismaInvoiceTransferSettlements },
  { provide: InvoiceCardSettlements, useClass: PrismaInvoiceCardSettlements },
  { provide: InvoiceCardRetentions, useClass: InvoiceCardRetentionReading },
];

@Global()
@Module({
  controllers: [
    AdminInvoiceIssuerController,
    AdminIssuedPiecesController,
    ...TRANSMISSION_CONTROLLERS,
  ],
  providers: [
    ...READINGS,
    ...INVOICING_PORTS,
    ...INVOICING_HANDLERS,
    ...INVOICING_CARD_SUBJECT,
    ...INVOICING_CHANNEL_PORTS,
    ...TRANSMISSION_PROVIDERS,
  ],
  exports: [...READINGS.map((reading) => reading.provide), ...INVOICING_CHANNEL_EXPORTS],
})
export class InvoicingModule {}
