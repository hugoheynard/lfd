import type { Provider, Type } from "@nestjs/common";

import { AppConfig } from "../../../platform/config/app-config.js";
import { AccessTokens } from "../keys/domain/access-tokens.js";
import { TicketSigner } from "../keys/domain/ticket-signer.js";
import { Ed25519TicketSigner } from "../keys/infrastructure/ed25519-ticket-signer.js";
import { HmacAccessTokens } from "../keys/infrastructure/hmac-access-tokens.js";
import { DueRemindersReader } from "../registration/domain/ports/registration.repository.js";
import { SendRemindersHandler } from "../registration/application/send-reminders.js";
import { ReminderSweepController } from "../registration/http/reminder-sweep.controller.js";
import { PrismaDueRemindersReader } from "../registration/infrastructure/prisma-due-reminders.reader.js";
import { RequestTicketLinksHandler } from "../tickets/application/request-ticket-links.js";
import { ResendTicketsHandler } from "../tickets/application/resend-tickets.js";
import {
  SessionHolderOfAddress,
  UpcomingHoldersOfAddress,
} from "../tickets/domain/ports/address-holders.js";
import { HolderTicketsReader } from "../tickets/domain/ports/holder-tickets.reader.js";
import { AdminResendTicketsController } from "../tickets/http/admin-resend.controller.js";
import { PublicTicketLinksController } from "../tickets/http/public-ticket-links.controller.js";
import {
  PrismaSessionHolderOfAddress,
  PrismaUpcomingHoldersOfAddress,
} from "../tickets/infrastructure/prisma-address-holders.js";
import { PrismaHolderTicketsReader } from "../tickets/infrastructure/prisma-holder-tickets.reader.js";
import { FolieEventMails } from "./application/folie-event-mails.js";
import { TicketLinks } from "./application/ticket-links.js";
import { FolieEventSite } from "./domain/folie-event-site.js";
import { ConfigFolieEventSite } from "./infrastructure/config-folie-event-site.js";

/**
 * **Les e-mails des billets** (`plan-e2.md`, § 6) : ce que la billetterie
 * monte pour écrire à son public — par la porte `Mail` du bloc `mail` —, le
 * rappel de la veille, « retrouver mes billets » et le renvoi par l'équipe.
 * Rangé à part pour que le module de la billetterie reste lisible.
 */
export const MAIL_CONTROLLERS: readonly Type[] = [
  ReminderSweepController,
  PublicTicketLinksController,
  AdminResendTicketsController,
];

/**
 * Ce qu'il faut pour écrire « vos billets » et leurs suites : les clés (le
 * lien d'accès, le QR), lues dans `AppConfig` au démarrage, le site, les
 * billets d'un détenteur. Des adaptateurs sans état, branchés par le module
 * de la billetterie ET par celui que le programme importe pour l'annulation
 * d'une soirée (`TicketingReadingsModule`).
 */
export const TICKET_MAIL_PROVIDERS: readonly Provider[] = [
  {
    provide: AccessTokens,
    useFactory: (config: AppConfig) => new HmacAccessTokens(config.folieEventAccessKey()),
    inject: [AppConfig],
  },
  {
    provide: TicketSigner,
    useFactory: (config: AppConfig) => new Ed25519TicketSigner(config.folieEventTicketKeys()),
    inject: [AppConfig],
  },
  { provide: FolieEventSite, useClass: ConfigFolieEventSite },
  { provide: HolderTicketsReader, useClass: PrismaHolderTicketsReader },
  TicketLinks,
  FolieEventMails,
];

export const MAIL_PROVIDERS: readonly Provider[] = [
  { provide: SessionHolderOfAddress, useClass: PrismaSessionHolderOfAddress },
  { provide: UpcomingHoldersOfAddress, useClass: PrismaUpcomingHoldersOfAddress },
  { provide: DueRemindersReader, useClass: PrismaDueRemindersReader },
  SendRemindersHandler,
  RequestTicketLinksHandler,
  ResendTicketsHandler,
];
