import type { Provider, Type } from "@nestjs/common";

import { AcceptTransferHandler } from "./application/accept-transfer.js";
import { ForgetTransferRecipientsHandler } from "./application/forget-transfer-recipients.js";
import { GetTransferOfferHandler } from "./application/get-transfer-offer.js";
import { OfferTransferHandler } from "./application/offer-transfer.js";
import { TicketTransferViews } from "./application/ticket-transfer-views.js";
import { WithdrawTransferHandler } from "./application/withdraw-transfer.js";
import { TicketTransferReader } from "./domain/ports/ticket-transfer.reader.js";
import { TicketTransferRepository } from "./domain/ports/ticket-transfer.repository.js";
import { PublicTransfersController } from "./http/public-transfers.controller.js";
import {
  PrismaTicketTransferReader,
  PrismaTicketTransferRepository,
} from "./infrastructure/prisma-ticket-transfers.js";

/** **La cession d'un billet** (`plan-e6.md`, § 5) : proposer, reprendre, accepter. */
export const TICKET_TRANSFER_CONTROLLERS: readonly Type[] = [PublicTransfersController];

export const TICKET_TRANSFER_PROVIDERS: readonly Provider[] = [
  { provide: TicketTransferRepository, useClass: PrismaTicketTransferRepository },
  { provide: TicketTransferReader, useClass: PrismaTicketTransferReader },
  TicketTransferViews,
  OfferTransferHandler,
  WithdrawTransferHandler,
  AcceptTransferHandler,
  GetTransferOfferHandler,
  ForgetTransferRecipientsHandler,
];
