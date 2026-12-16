import {
  carryOverDecisionPayloadSchema,
  floorClienteleQuerySchema,
  pricingReasonPayloadSchema,
  setPriceFloorPayloadSchema,
  type CarryOverDecisionPayload,
  type CreatedIdResponse,
  type FloorClienteleQuery,
  type PriceLimitsView,
  type ParsedSetPriceFloorPayload,
  type PriceScopePayload,
  type PricingReasonPayload,
} from "@lfd/contracts";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { ZodBody, ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { ListPriceLimitsQuery } from "../application/queries/list-price-limits.query.js";
import { ArchivePriceFloorCommand } from "../application/commands/archive-price-floor.command.js";
import { ConfirmPriceFloorCommand } from "../application/commands/confirm-price-floor.command.js";
import { SetPriceFloorCommand } from "../application/commands/set-price-floor.command.js";
import { CarryOverPriceFloorCommand } from "../application/commands/carry-over-price-floor.command.js";
import { UnknownPriceScopeError } from "../domain/pricing-errors.js";
import type { FloorClientele } from "../domain/entities/pricing-floor.js";
import type { PriceFloorPolicy } from "../domain/floor-policy.js";
import type { PriceFloor, PriceScope } from "../domain/price-rule.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Les limites** — ce qui empêche l'empilement des étages de descendre trop bas.
 *
 * Séparé des règles, et pas seulement par volume : une limite n'a ni étage, ni
 * audience, ni fenêtre. Elle n'est pas une couche de prix, c'est ce qui les
 * arbitre — et ses trois gestes (poser, confirmer, archiver) ne ressemblent à
 * aucun de ceux d'une règle.
 *
 * Une limite se désigne par sa **portée** et sa **clientèle**, jamais par un
 * identifiant : c'est ce que l'écran connaît. La clientèle vaut `pro` quand
 * elle n'est pas dite — le front en ligne n'envoie rien, et vise le pro.
 *
 * 🔴 **Sa propre surface, `lfc_price_limits`, et plus `b2b_pricing`**
 * (`limites-de-prix.md`) : les routes changent de garde, pas
 * d'adresse. Une surface par contrôleur plutôt qu'un `@RequirePermission` par
 * route : ce dernier aurait marché, mais une route ajoutée plus tard ici
 * retomberait sur la ressource de surface — donc sur `b2b_pricing`.
 */
@Controller("admin/pricing")
@AdminSurface("lfc_price_limits")
export class AdminPriceFloorsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les limites en vigueur d'une clientèle — la vue Comptabilité. */
  @Get("floors")
  @AgentRead("Les prix planchers en vigueur pour une clientèle")
  async listFloors(
    @Query(new ZodQuery(floorClienteleQuerySchema)) query: FloorClienteleQuery,
  ): Promise<PriceLimitsView> {
    return this.queries.execute<ListPriceLimitsQuery, PriceLimitsView>(
      new ListPriceLimitsQuery(query.clientele),
    );
  }

  @Put("floors")
  @HttpCode(HttpStatus.NO_CONTENT)
  async setFloor(
    @Body(new ZodBody(setPriceFloorPayloadSchema)) payload: ParsedSetPriceFloorPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<SetPriceFloorCommand, void>(
      new SetPriceFloorCommand(
        toScope(payload.scope),
        payload.clientele,
        toPolicy(payload),
        staffUserId,
        intentKey,
      ),
    );
  }

  /**
   * **Confirmer** une limite sans la changer : l'intention est maintenue, sa
   * référence et sa date repartent d'aujourd'hui.
   *
   * `POST` et non `PUT` : ce n'est pas une écriture idempotente de valeur, c'est
   * un acte daté — « j'ai regardé l'écart, et je maintiens ». Le rejouer
   * n'écrase rien, il redate.
   */
  @Post("floors/global/confirm")
  @HttpCode(HttpStatus.NO_CONTENT)
  async confirmGlobalFloor(
    @Query(new ZodQuery(floorClienteleQuerySchema)) query: FloorClienteleQuery,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.confirmFloorOn(
      { type: "global", id: null },
      query.clientele,
      staffUserId,
      intentKey,
    );
  }

  @Post("floors/:scopeType/:scopeId/confirm")
  @HttpCode(HttpStatus.NO_CONTENT)
  async confirmFloor(
    @Param("scopeType") scopeType: string,
    @Param("scopeId") scopeId: string,
    @Query(new ZodQuery(floorClienteleQuerySchema)) query: FloorClienteleQuery,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.confirmFloorOn(
      { type: parseScopeType(scopeType), id: scopeId },
      query.clientele,
      staffUserId,
      intentKey,
    );
  }

  private async confirmFloorOn(
    scope: PriceScopePayload,
    clientele: FloorClientele,
    staffUserId: string,
    intentKey: string,
  ): Promise<void> {
    await this.commands.execute<ConfirmPriceFloorCommand, void>(
      new ConfirmPriceFloorCommand(toScope(scope), clientele, staffUserId, intentKey),
    );
  }

  /**
   * La limite **globale** — elle ne désigne aucune cible, donc son chemin n'en
   * porte pas.
   *
   * Deux routes plutôt qu'une avec un segment vide : `DELETE .../floors/global/`
   * ne s'apparie tout simplement pas, un segment vide n'étant pas un segment.
   * Le premier essai l'avait supposé et rendait un 404 qui accusait la donnée
   * alors que c'était le routage.
   */
  /**
   * **Reporter** cette version de plancher sur la référence née d'un
   * détachement (`saisir-un-prix.md`, § 4). ICI, sous
   * `lfc_price_limits`, et jamais sous le panneau des décisions
   * (`b2b_pricing`) : il donnerait le plancher à qui n'a pas le droit de le
   * poser (§ 4).
   */
  @Post("floors/:id/carry-over")
  @HttpCode(HttpStatus.CREATED)
  @Idempotent(
    "report : rejoué, la décision est déjà reportée sur la nouvelle référence et le cas d'usage refuse (409 DecisionAlreadyCarriedError) sous le verrou du report, avant tout tirage d'identifiant ni écriture",
  )
  async carryOverFloor(
    @Param("id") id: string,
    @Body(new ZodBody(carryOverDecisionPayloadSchema)) payload: CarryOverDecisionPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<CreatedIdResponse> {
    const posed = await this.commands.execute<CarryOverPriceFloorCommand, string>(
      new CarryOverPriceFloorCommand(
        id,
        payload.fromSku,
        payload.toSku,
        payload.reason,
        staffUserId,
      ),
    );
    return { id: posed };
  }

  /**
   * **Archiver** une limite, avec le motif que l'écran a demandé.
   *
   * Doublon apparent du `DELETE` d'à côté, et pourtant nécessaire : un `DELETE`
   * ne porte pas de corps de façon fiable à travers les intermédiaires HTTP, et
   * le motif est précisément ce qu'on veut garder. Le `DELETE` reste, sans
   * motif, pour l'appelant qui n'en a pas.
   */
  @Post("floors/global/archive")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "archive le plancher en vigueur : rejouée, il n'y en a plus et la requête est refusée (404 PriceFloorNotFoundError) avant toute écriture ni tout acte",
  )
  async archiveGlobalFloor(
    @Body(new ZodBody(pricingReasonPayloadSchema)) payload: PricingReasonPayload,
    @Query(new ZodQuery(floorClienteleQuerySchema)) query: FloorClienteleQuery,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.archiveFloorOn(
      { type: "global", id: null },
      query.clientele,
      staffUserId,
      payload.reason,
    );
  }

  @Post("floors/:scopeType/:scopeId/archive")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "archive le plancher en vigueur : rejouée, il n'y en a plus et la requête est refusée (404 PriceFloorNotFoundError) avant toute écriture ni tout acte",
  )
  async archiveScopedFloor(
    @Param("scopeType") scopeType: string,
    @Param("scopeId") scopeId: string,
    @Body(new ZodBody(pricingReasonPayloadSchema)) payload: PricingReasonPayload,
    @Query(new ZodQuery(floorClienteleQuerySchema)) query: FloorClienteleQuery,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.archiveFloorOn(
      { type: parseScopeType(scopeType), id: scopeId },
      query.clientele,
      staffUserId,
      payload.reason,
    );
  }

  @Delete("floors/global")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "archive le plancher en vigueur : rejouée, il n'y en a plus et la requête est refusée (404 PriceFloorNotFoundError) avant toute écriture ni tout acte",
  )
  async removeGlobalFloor(
    @Query(new ZodQuery(floorClienteleQuerySchema)) query: FloorClienteleQuery,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.archiveFloorOn({ type: "global", id: null }, query.clientele, staffUserId);
  }

  @Delete("floors/:scopeType/:scopeId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "archive le plancher en vigueur : rejouée, il n'y en a plus et la requête est refusée (404 PriceFloorNotFoundError) avant toute écriture ni tout acte",
  )
  async removeFloor(
    @Param("scopeType") scopeType: string,
    @Param("scopeId") scopeId: string,
    @Query(new ZodQuery(floorClienteleQuerySchema)) query: FloorClienteleQuery,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.archiveFloorOn(
      { type: parseScopeType(scopeType), id: scopeId },
      query.clientele,
      staffUserId,
    );
  }

  /** Retirer une limite l'**archive** : rien ne s'efface, ici non plus. */
  private async archiveFloorOn(
    scope: PriceScopePayload,
    clientele: FloorClientele,
    staffUserId: string,
    reason: string | null = null,
  ): Promise<void> {
    await this.commands.execute<ArchivePriceFloorCommand, void>(
      new ArchivePriceFloorCommand(toScope(scope), clientele, staffUserId, reason),
    );
  }
}

function toScope(scope: PriceScopePayload): PriceScope {
  return { type: scope.type, id: scope.id };
}

/**
 * Payload → politique de plancher : le **mur**, et la **porte** s'il y en a une.
 *
 * Les conditions d'ouverture traversent telles quelles ; c'est l'agrégat qui
 * refuse une porte sans clé, ou une porte au-dessus du mur.
 */
function toPolicy(payload: ParsedSetPriceFloorPayload): PriceFloorPolicy {
  const dynamic = payload.dynamic;
  return {
    hard: toFloor(payload.mode, payload.value),
    dynamic:
      dynamic === null
        ? null
        : { floor: toFloor(dynamic.mode, dynamic.value), unlock: dynamic.unlock },
  };
}

function toFloor(mode: "percent" | "amount", value: number): PriceFloor {
  return mode === "percent"
    ? { mode: "percent", bp: value }
    : { mode: "amount", millicents: value };
}

const SCOPE_TYPES = ["global", "category", "product", "variant"] as const;

/**
 * Le segment de chemin est une chaîne libre : le valider ici évite qu'une portée
 * inventée descende jusqu'au domaine, où elle ne correspondrait à rien et
 * ressortirait en « aucune limite posée » — un 404 qui mentirait sur la cause.
 */
function parseScopeType(value: string): (typeof SCOPE_TYPES)[number] {
  const match = SCOPE_TYPES.find((candidate) => candidate === value);
  if (match === undefined) {
    throw new UnknownPriceScopeError(value);
  }
  return match;
}
