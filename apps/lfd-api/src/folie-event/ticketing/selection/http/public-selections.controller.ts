import {
  FOLIE_EVENT_SELECTION_HEADER,
  type FolieEventSelectionOpenedView,
  type FolieEventSelectionView,
} from "@lfd/folie-event-contracts";
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Req,
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { Throttle } from "@nestjs/throttler";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { resolveClientIp } from "../../../../platform/security/client-ip.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import { HoldResaleTicketsCommand } from "../../resale/application/hold-resale-tickets.js";
import { AcceptTermsCommand } from "../application/accept-terms.js";
import { ApplyPromoCodeCommand } from "../application/apply-promo-code.js";
import { GetSelectionQuery } from "../application/get-selection.js";
import { GiveBillingCommand } from "../application/give-billing.js";
import { HoldSeatsCommand } from "../application/hold-seats.js";
import { OpenSelectionCommand } from "../application/open-selection.js";
import { ReleaseHoldCommand } from "../application/release-hold.js";
import {
  acceptTermsSchema,
  applyPromoCodeSchema,
  giveBillingSchema,
  holdResaleSchema,
  holdSeatsSchema,
  openSelectionSchema,
  type AcceptTermsPayload,
  type ApplyPromoCodePayload,
  type GiveBillingPayload,
  type HoldResalePayload,
  type HoldSeatsPayload,
  type OpenSelectionPayload,
} from "./selection-payloads.js";

/**
 * Par IP, un premier filtre en mémoire : la défense est en base (trois
 * sélections par connexion et par événement, une par adresse, `plan-e4.md`,
 * § 13, point 2).
 */
const REQUESTS_PER_IP = 20;
/** La relecture, elle, se répète pendant qu'un paiement se confirme, à plusieurs derrière une connexion. */
const READS_PER_IP = 120;
const MINUTE_MS = 60_000;

function secretOf(header: string | undefined): string | null {
  const secret = header?.trim() ?? "";
  return secret === "" ? null : secret;
}

/**
 * **La sélection** (`plan-e4.md`, § 5.2, § 5.8 et § 9), sans compte : ouvrir,
 * garder des places, en rendre, relire. Adresses sous
 * `/folie-event/public/selections`. Le secret envoyé à l'ouverture se présente
 * ensuite dans l'en-tête `X-Folie-Event-Selection-Token` ; un secret absent ou faux
 * répond le même 404 qu'une sélection inconnue.
 *
 * Un code promo se pose sur la sélection, dans le corps (`POST …/:id/promo`) :
 * sa remise se déduit, ses tarifs cachés s'ouvrent.
 *
 * L'adresse de facturation se donne avant de payer (`PUT …/:id/billing`) :
 * chaque achat payant a sa facture (`plan-e5.md`, § 12.5).
 *
 * La case des conditions se coche avant de payer (`PUT …/:id/terms`) : les CGV du vendeur et
 * ce que la soirée impose à l'entrée. Changées depuis l'affichage : 409.
 *
 * Refus : soirée fermée ou complète (409), échue (409), une sélection déjà en
 * cours pour l'adresse (409), trop de sélections depuis la connexion (409),
 * débit dépassé (429). Le plafond par adresse ne se dit pas : 202, rien de gardé.
 */
@Controller("public/selections")
@Public()
@UseInterceptors(TicketingKeysMissingInterceptor)
@Throttle({ default: { limit: REQUESTS_PER_IP, ttl: MINUTE_MS } })
export class PublicSelectionsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** `no-store` : la réponse porte le secret. */
  @Post()
  @Idempotent(
    "par le secret que tire l'écran, unique en base (selection_secret_hash_key) : renvoyé, il rend la même sélection ; terminée, ou pour une autre demande, il est refusé (409)",
  )
  @Header("Cache-Control", "no-store")
  open(
    @Body(new ZodBody(openSelectionSchema)) payload: OpenSelectionPayload,
    @Req() request: Record<string, unknown>,
  ): Promise<FolieEventSelectionOpenedView> {
    const { eventSlug, secret, ...buyer } = payload;
    return this.commands.execute<OpenSelectionCommand, FolieEventSelectionOpenedView>(
      new OpenSelectionCommand(eventSlug, buyer, resolveClientIp(request), secret),
    );
  }

  @Get(":selectionId")
  @Throttle({ default: { limit: READS_PER_IP, ttl: MINUTE_MS } })
  @Header("Cache-Control", "no-store")
  read(
    @Headers(FOLIE_EVENT_SELECTION_HEADER) secret: string | undefined,
    @Param("selectionId") selectionId: string,
  ): Promise<FolieEventSelectionView> {
    return this.queries.execute<GetSelectionQuery, FolieEventSelectionView>(
      new GetSelectionQuery(selectionId, secretOf(secret)),
    );
  }

  @Post(":selectionId/lines")
  @Idempotent(
    "non : chaque appel garde de nouvelles places. Le plafond par adresse, jugé sur toute la sélection sous un verrou, borne ce qu'un rejeu peut garder, et l'échéance unique rend tout",
  )
  @HttpCode(HttpStatus.ACCEPTED)
  async hold(
    @Headers(FOLIE_EVENT_SELECTION_HEADER) secret: string | undefined,
    @Param("selectionId") selectionId: string,
    @Body(new ZodBody(holdSeatsSchema)) payload: HoldSeatsPayload,
  ): Promise<void> {
    await this.commands.execute<HoldSeatsCommand, void>(
      new HoldSeatsCommand(selectionId, secretOf(secret), payload.sessionId, payload.lines),
    );
  }

  /** Des billets que d'autres clients revendent (`plan-e6.md`, § 6.3). */
  @Post(":selectionId/resale-lines")
  @Idempotent(
    "non : chaque appel garde d'autres billets en revente. Le plafond par adresse, jugé sur toute la sélection sous un verrou, borne ce qu'un rejeu peut garder, et l'échéance unique rend tout",
  )
  @HttpCode(HttpStatus.ACCEPTED)
  async holdResale(
    @Headers(FOLIE_EVENT_SELECTION_HEADER) secret: string | undefined,
    @Param("selectionId") selectionId: string,
    @Body(new ZodBody(holdResaleSchema)) payload: HoldResalePayload,
  ): Promise<void> {
    const { sessionId, ticketTypeId, count } = payload;
    await this.commands.execute<HoldResaleTicketsCommand, void>(
      new HoldResaleTicketsCommand(selectionId, secretOf(secret), sessionId, ticketTypeId, count),
    );
  }

  @Post(":selectionId/promo")
  @Idempotent(
    "par nature : une sélection porte une utilisation au plus (promo_use_one_per_selection) ; le même code reposé ne prend rien de plus, un autre est refusé (409)",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async applyPromo(
    @Headers(FOLIE_EVENT_SELECTION_HEADER) secret: string | undefined,
    @Param("selectionId") selectionId: string,
    @Body(new ZodBody(applyPromoCodeSchema)) payload: ApplyPromoCodePayload,
  ): Promise<void> {
    await this.commands.execute<ApplyPromoCodeCommand, void>(
      new ApplyPromoCodeCommand(selectionId, secretOf(secret), payload.code),
    );
  }

  @Put(":selectionId/billing")
  @Idempotent("par nature : la même adresse redonnée remplace la même adresse")
  @HttpCode(HttpStatus.NO_CONTENT)
  async giveBilling(
    @Headers(FOLIE_EVENT_SELECTION_HEADER) secret: string | undefined,
    @Param("selectionId") selectionId: string,
    @Body(new ZodBody(giveBillingSchema)) payload: GiveBillingPayload,
  ): Promise<void> {
    await this.commands.execute<GiveBillingCommand, void>(
      new GiveBillingCommand(selectionId, secretOf(secret), payload),
    );
  }

  @Put(":selectionId/terms")
  @Idempotent("par nature : la même version acceptée de nouveau remplace la même acceptation")
  @HttpCode(HttpStatus.NO_CONTENT)
  async acceptTerms(
    @Headers(FOLIE_EVENT_SELECTION_HEADER) secret: string | undefined,
    @Param("selectionId") selectionId: string,
    @Body(new ZodBody(acceptTermsSchema)) seen: AcceptTermsPayload,
  ): Promise<void> {
    await this.commands.execute<AcceptTermsCommand, void>(
      new AcceptTermsCommand(selectionId, secretOf(secret), seen),
    );
  }

  @Delete(":selectionId/lines/:lineId")
  @Idempotent(
    "par nature : une ligne déjà rendue ne change plus (UPDATE … WHERE state = 'held'), et seule la garde réellement rendue remet ses places",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async release(
    @Headers(FOLIE_EVENT_SELECTION_HEADER) secret: string | undefined,
    @Param("selectionId") selectionId: string,
    @Param("lineId") lineId: string,
  ): Promise<void> {
    await this.commands.execute<ReleaseHoldCommand, void>(
      new ReleaseHoldCommand(selectionId, secretOf(secret), lineId),
    );
  }
}
