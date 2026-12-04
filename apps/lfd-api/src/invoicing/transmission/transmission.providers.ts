import type { Provider, Type } from "@nestjs/common";

import { ChorusStandings } from "../channels/readings/chorus-standings.js";
import { NoteChorusAcceptanceHandler } from "./application/commands/note-chorus-acceptance.handler.js";
import { NoteChorusDepositHandler } from "./application/commands/note-chorus-deposit.handler.js";
import { NoteChorusRejectionHandler } from "./application/commands/note-chorus-rejection.handler.js";
import { TransmitPublicInvoice } from "./application/handlers/transmit-public-invoice.handler.js";
import { GetChorusDepositPdfHandler } from "./application/queries/get-chorus-deposit-pdf.handler.js";
import { ListChorusInvoicesDepositedHandler } from "./application/queries/list-chorus-invoices-deposited.handler.js";
import { ListChorusInvoicesToDepositHandler } from "./application/queries/list-chorus-invoices-to-deposit.handler.js";
import { ChorusDepositRepository } from "./domain/ports/chorus-deposit.repository.js";
import { ChorusInvoicesReader } from "./domain/ports/chorus-invoices.reader.js";
import { EInvoiceTransport } from "./domain/ports/e-invoice-transport.js";
import { AdminChorusDepositsController } from "./http/admin-chorus-deposits.controller.js";
import { ManualChorusDeposit } from "./infrastructure/manual-chorus-deposit.js";
import { PrismaChorusDepositRepository } from "./infrastructure/prisma-chorus-deposit.repository.js";
import { PrismaChorusInvoicesReader } from "./infrastructure/prisma-chorus-invoices.reader.js";
import { PrismaChorusStandings } from "./infrastructure/prisma-chorus-standings.js";

/**
 * **La transmission** d'une facture d'organisme public : le dépôt sur Chorus
 * Pro, à la main. Le transport est `ManualChorusDeposit` ; celui de la
 * plateforme agréée se branchera sur le même port.
 */
export const TRANSMISSION_PROVIDERS: readonly Provider[] = [
  { provide: ChorusDepositRepository, useClass: PrismaChorusDepositRepository },
  { provide: ChorusInvoicesReader, useClass: PrismaChorusInvoicesReader },
  { provide: EInvoiceTransport, useClass: ManualChorusDeposit },
  NoteChorusDepositHandler,
  NoteChorusRejectionHandler,
  NoteChorusAcceptanceHandler,
  ListChorusInvoicesToDepositHandler,
  ListChorusInvoicesDepositedHandler,
  GetChorusDepositPdfHandler,
  TransmitPublicInvoice,
];

/** L'état Chorus d'une page de pièces, que le canal publie (`ChorusStandings`). */
export const CHORUS_STANDINGS_READING = {
  provide: ChorusStandings,
  useClass: PrismaChorusStandings,
};

export const TRANSMISSION_CONTROLLERS: readonly Type[] = [AdminChorusDepositsController];
