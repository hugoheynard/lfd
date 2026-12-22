import type { Provider, Type } from "@nestjs/common";

import { CancelPayerCardInvoicingHandler } from "./application/commands/cancel-payer-card-invoicing.handler.js";
import { SetPayerCardInvoicingHandler } from "./application/commands/set-payer-card-invoicing.handler.js";
import { RingCardGroupedInvoiceBlocked } from "./application/handlers/ring-card-grouped-invoice-blocked.handler.js";
import { GetPayerCardInvoicingHandler } from "./application/queries/get-payer-card-invoicing.handler.js";
import { CardGroupedInvoicer } from "./application/services/card-grouped-invoicer.js";
import { CardGroupedPayerInvoicing } from "./application/services/card-grouped-payer-invoicing.js";
import { CardGroupingResolver } from "./application/services/card-grouping-resolver.js";
import {
  CardGroupedInvoiceOutcomes,
  CardGroupedOutcomeReader,
} from "./domain/ports/card-grouped-invoice-outcomes.js";
import { CardGroupedClosureInvoicing } from "./domain/ports/card-grouped-closure-invoicing.js";
import { CardGroupedOrdersReader } from "./domain/ports/card-grouped-orders.reader.js";
import { CardGroupingSettingsReader } from "./domain/ports/card-grouping-settings.reader.js";
import { PayerCardInvoicingReader } from "./domain/ports/payer-card-invoicing.reader.js";
import { PayerCardInvoicingRepository } from "./domain/ports/payer-card-invoicing.repository.js";
import { PayerCardOrdersAwaitingInvoiceReader } from "./domain/ports/payer-card-orders-awaiting-invoice.reader.js";
import { AdminPayerCardInvoicingController } from "./http/admin-payer-card-invoicing.controller.js";
import {
  PrismaCardGroupedInvoiceOutcomes,
  PrismaCardGroupedOutcomeReader,
} from "./infrastructure/prisma-card-grouped-invoice-outcomes.js";
import {
  PrismaCardGroupedOrdersReader,
  PrismaCardGroupingSettingsReader,
} from "./infrastructure/prisma-card-grouping.readers.js";
import { PrismaPayerCardInvoicingReader } from "./infrastructure/prisma-payer-card-invoicing.reader.js";
import { PrismaPayerCardInvoicingRepository } from "./infrastructure/prisma-payer-card-invoicing.repository.js";
import { PrismaPayerCardOrdersAwaitingInvoiceReader } from "./infrastructure/prisma-payer-card-orders-awaiting-invoice.reader.js";

/**
 * La facture des paiements par carte d'un payeur — le réglage et ses gestes,
 * le verdict « regroupée », la facture regroupée de la clôture
 * (`plan-facture-carte-regroupee.md`). Les ports du mode et du verrou du
 * payeur viennent de `BILLING_MODE_PROVIDERS` ; ceux de la facture carte, de
 * `CARD_INVOICE_PROVIDERS`.
 */
export const CARD_GROUPING_PROVIDERS: readonly Provider[] = [
  { provide: PayerCardInvoicingRepository, useClass: PrismaPayerCardInvoicingRepository },
  { provide: PayerCardInvoicingReader, useClass: PrismaPayerCardInvoicingReader },
  {
    provide: PayerCardOrdersAwaitingInvoiceReader,
    useClass: PrismaPayerCardOrdersAwaitingInvoiceReader,
  },
  { provide: CardGroupingSettingsReader, useClass: PrismaCardGroupingSettingsReader },
  { provide: CardGroupedOrdersReader, useClass: PrismaCardGroupedOrdersReader },
  { provide: CardGroupedOutcomeReader, useClass: PrismaCardGroupedOutcomeReader },
  { provide: CardGroupedInvoiceOutcomes, useClass: PrismaCardGroupedInvoiceOutcomes },
  CardGroupingResolver,
  CardGroupedPayerInvoicing,
  { provide: CardGroupedClosureInvoicing, useClass: CardGroupedInvoicer },
  RingCardGroupedInvoiceBlocked,
  SetPayerCardInvoicingHandler,
  CancelPayerCardInvoicingHandler,
  GetPayerCardInvoicingHandler,
];

export const CARD_GROUPING_CONTROLLERS: readonly Type[] = [AdminPayerCardInvoicingController];
