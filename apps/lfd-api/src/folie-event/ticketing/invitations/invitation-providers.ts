import type { Provider, Type } from "@nestjs/common";

import { AppConfig } from "../../../platform/config/app-config.js";
import { AcceptInvitationHandler } from "./application/accept-invitation.js";
import { CloseOfferLinkHandler } from "./application/close-offer-link.js";
import { GetInvitationHandler } from "./application/get-invitation.js";
import { InvitationLinks } from "./application/invitation-links.js";
import { ListOfferLinksHandler } from "./application/list-offer-links.js";
import { OpenOfferLinkHandler } from "./application/open-offer-link.js";
import { OfferLinkTokens } from "./domain/offer-link-tokens.js";
import { OfferLinkRepository } from "./domain/ports/offer-link.repository.js";
import { OfferLinksReader } from "./domain/ports/offer-links.reader.js";
import { AdminOfferLinksController } from "./http/admin-offer-links.controller.js";
import { PublicInvitationsController } from "./http/public-invitations.controller.js";
import { HmacOfferLinkTokens } from "./infrastructure/hmac-offer-link-tokens.js";
import {
  PrismaOfferLinkRepository,
  PrismaOfferLinksReader,
} from "./infrastructure/prisma-offer-links.js";

/** **L'invitation par un lien**, rangée à part pour que le module reste lisible. */
export const INVITATION_CONTROLLERS: readonly Type[] = [
  AdminOfferLinksController,
  PublicInvitationsController,
];

export const INVITATION_PROVIDERS: readonly Provider[] = [
  {
    provide: OfferLinkTokens,
    useFactory: (config: AppConfig) => new HmacOfferLinkTokens(config.folieEventAccessKey()),
    inject: [AppConfig],
  },
  { provide: OfferLinkRepository, useClass: PrismaOfferLinkRepository },
  { provide: OfferLinksReader, useClass: PrismaOfferLinksReader },
  InvitationLinks,
  OpenOfferLinkHandler,
  CloseOfferLinkHandler,
  ListOfferLinksHandler,
  GetInvitationHandler,
  AcceptInvitationHandler,
];
