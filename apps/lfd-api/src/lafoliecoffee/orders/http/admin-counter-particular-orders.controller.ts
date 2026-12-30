import {
  type AdminOrderEstimateView,
  type CounterParticularOrderEstimatePayload,
  counterParticularOrderEstimatePayloadSchema,
  type CounterParticularOrderPayload,
  counterParticularOrderPayloadSchema,
  type CounterParticularDeliveryView,
  type CounterParticularPlacedOrderResponse,
  type CustomerShelfPricesView,
  hasStaffPermission,
  type StaffPermission,
} from "@lfd/backoffice-contracts";
import { deliveryOpenTo, type DeliveryAvailabilityView } from "@lfd/contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface, RequirePermission } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffPermissions, StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { GetDeliveryAvailabilityQuery } from "../../delivery-availability/application/queries/get-delivery-availability.query.js";
import {
  PlaceParticularOrderAtCounterCommand,
  type PlaceParticularOrderAtCounterResult,
} from "../application/commands/place-particular-order-at-counter.command.js";
import { EstimateParticularOrderAtCounterQuery } from "../application/queries/estimate-particular-order-at-counter.query.js";
import { ReadCounterParticularShelfPricesQuery } from "../application/queries/read-counter-particular-shelf-prices.js";
import { mayExceedItemLimits } from "./item-limit-override-permissions.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Surface de la **commande d'un particulier notée au comptoir**, à régler à
 * la caisse de la boutique
 * (`documentation/commandes/passation/commande-particulier-reglee-en-boutique.md`, § 4–5).
 *
 * Ses routes à elle, distinctes de la saisie pro (§ 2 : ne pas mélanger les
 * deux saisies), sous le même droit (`b2b_place_order:write`) et la surface
 * du comptoir, comme la recherche des particuliers. Une commande partie du bon d'un
 * événement demande en plus `events:write`.
 */
@Controller("admin/counter/particular-orders")
@AdminSurface("b2b_counter")
export class AdminCounterParticularOrdersController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  /**
   * Le rayon d'un particulier, tel qu'il le verrait dans son espace : mêmes
   * articles, mêmes prix TTC, mêmes promotions publiques — jamais le
   * catalogue entier ni un prix pro (§ 5).
   */
  @Get("shelf-prices")
  @AgentRead("Les articles et prix publics pour une commande de particulier au comptoir")
  @RequirePermission("b2b_place_order:write")
  shelfPrices(): Promise<CustomerShelfPricesView> {
    return this.queries.execute<ReadCounterParticularShelfPricesQuery, CustomerShelfPricesView>(
      new ReadCounterParticularShelfPricesQuery(),
    );
  }

  /** L'équipe peut-elle livrer un particulier — le réglage ④, réduit à sa réponse. */
  @Get("delivery")
  @AgentRead("Si l'équipe peut livrer un particulier depuis le comptoir")
  @RequirePermission("b2b_place_order:write")
  async delivery(): Promise<CounterParticularDeliveryView> {
    const settings = await this.queries.execute<
      GetDeliveryAvailabilityQuery,
      DeliveryAvailabilityView
    >(new GetDeliveryAvailabilityQuery());
    return {
      open: deliveryOpenTo(settings, "b2c", "staff"),
      windowMode: settings.windowMode,
    };
  }

  /** Ce que la commande coûterait, au centime — `POST` : le panier ne tient pas dans une URL. */
  @Post("estimate")
  @RequirePermission("b2b_place_order:write")
  @HttpCode(HttpStatus.OK)
  @Idempotent(
    "calcul pur en POST : compose le devis de la commande en mémoire, n'écrit rien et n'envoie rien",
  )
  estimate(
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(counterParticularOrderEstimatePayloadSchema))
    payload: CounterParticularOrderEstimatePayload,
    @StaffPermissions() permissions: readonly StaffPermission[],
  ): Promise<AdminOrderEstimateView> {
    return this.queries.execute<EstimateParticularOrderAtCounterQuery, AdminOrderEstimateView>(
      new EstimateParticularOrderAtCounterQuery(
        staffUserId,
        payload,
        hasStaffPermission(permissions, "b2b_offer_order:write"),
        hasStaffPermission(permissions, "events:write"),
        mayExceedItemLimits(permissions),
      ),
    );
  }

  /**
   * Note la commande. Une fois par intention : l'écran envoie sa clé
   * (`Idempotency-Key`), et un double clic rend la même commande.
   */
  @Post()
  @RequirePermission("b2b_place_order:write")
  @HttpCode(HttpStatus.CREATED)
  async place(
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(counterParticularOrderPayloadSchema)) payload: CounterParticularOrderPayload,
    @IntentKey() intentKey: string,
    @StaffPermissions() permissions: readonly StaffPermission[],
  ): Promise<CounterParticularPlacedOrderResponse> {
    const placed = await this.commands.execute<
      PlaceParticularOrderAtCounterCommand,
      PlaceParticularOrderAtCounterResult
    >(
      new PlaceParticularOrderAtCounterCommand(
        staffUserId,
        payload,
        intentKey,
        hasStaffPermission(permissions, "b2b_offer_order:write"),
        hasStaffPermission(permissions, "events:write"),
        mayExceedItemLimits(permissions),
      ),
    );
    return { id: placed.id, orderNumber: placed.orderNumber, totalCents: placed.totalCents };
  }
}
