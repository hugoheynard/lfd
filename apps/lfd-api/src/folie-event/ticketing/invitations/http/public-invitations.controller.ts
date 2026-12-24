import {
  FOLIE_EVENT_INVITATION_HEADER,
  type FolieEventPublicInvitationView,
} from "@lfd/folie-event-contracts";
import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { Throttle } from "@nestjs/throttler";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import { RegistrationAddressThrottleGuard } from "../../registration/http/registration-address-throttle.guard.js";
import { AcceptInvitationCommand } from "../application/accept-invitation.js";
import { GetInvitationQuery } from "../application/get-invitation.js";
import { acceptInvitationSchema, type AcceptInvitationBody } from "./offer-link-payloads.js";

/** Par IP : chaque prise envoie un e-mail à une adresse que le visiteur choisit. */
const CLAIMS_PER_IP = 10;
const READS_PER_IP = 30;
const MINUTE_MS = 60_000;

function tokenOf(header: string | undefined): string | null {
  const token = header?.trim() ?? "";
  return token === "" ? null : token;
}

/**
 * **L'invitation par un lien** (`plan-outils-equipe.md`, § 8), sans compte, sous
 * `/folie-event/public/invitations`. Le jeton voyage dans l'en-tête
 * `X-Folie-Event-Invitation-Token`, jamais dans l'adresse.
 *
 * Prendre répond `202` sans corps, que la place soit neuve ou déjà prise par
 * cette adresse. Deux seaux, par IP et par adresse, comme l'inscription ; mais
 * seul le maximum du lien borne vraiment ce qu'une personne à plusieurs adresses
 * peut prendre.
 */
@Controller("public/invitations")
@Public()
@UseInterceptors(TicketingKeysMissingInterceptor)
export class PublicInvitationsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @Throttle({ default: { limit: READS_PER_IP, ttl: MINUTE_MS } })
  @Header("Cache-Control", "no-store")
  read(
    @Headers(FOLIE_EVENT_INVITATION_HEADER) invitation: string | undefined,
  ): Promise<FolieEventPublicInvitationView> {
    return this.queries.execute<GetInvitationQuery, FolieEventPublicInvitationView>(
      new GetInvitationQuery(tokenOf(invitation)),
    );
  }

  @Post("accept")
  @Idempotent(
    "route publique, sans acteur : une place par lien et par adresse, unique en base (offer_link_claim_pkey) ; refaite, elle renvoie l'e-mail une fois par heure au plus",
  )
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: CLAIMS_PER_IP, ttl: MINUTE_MS } })
  @UseGuards(RegistrationAddressThrottleGuard)
  async accept(
    @Headers(FOLIE_EVENT_INVITATION_HEADER) invitation: string | undefined,
    @Body(new ZodBody(acceptInvitationSchema)) body: AcceptInvitationBody,
  ): Promise<void> {
    await this.commands.execute<AcceptInvitationCommand, void>(
      new AcceptInvitationCommand(tokenOf(invitation), body),
    );
  }
}
