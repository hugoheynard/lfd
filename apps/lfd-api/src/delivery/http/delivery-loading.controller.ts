import {
  type DeclaredTransferBinsView,
  type DeclareTransferBinsPayload,
  declareTransferBinsPayloadSchema,
  type DeliveryLoadingDayView,
  type DeliveryTransferBinsView,
  type DeliveryLoadingPlanView,
  type DeliveryLoadingRoundView,
  type DepartDeliveryRoundPayload,
  departDeliveryRoundPayloadSchema,
  type LoadDeliveryBinPayload,
  loadDeliveryBinPayloadSchema,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { z } from "zod";

import { AdminSurface } from "../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../platform/shared/http/zod-body.pipe.js";
import { DeclareTransferBinsCommand } from "../application/commands/declare-transfer-bins.command.js";
import { DepartDeliveryRoundCommand } from "../application/commands/depart-delivery-round.command.js";
import { GetDeliveryTransferBinsQuery } from "../application/queries/get-delivery-transfer-bins.query.js";
import { LoadDeliveryBinCommand } from "../application/commands/load-delivery-bin.command.js";
import { UnloadDeliveryBinCommand } from "../application/commands/unload-delivery-bin.command.js";
import { GetDeliveryLoadingPlanQuery } from "../application/queries/get-delivery-loading-plan.query.js";
import { GetDeliveryLoadingDayQuery } from "../application/queries/get-delivery-loading-day.query.js";
import { GetDeliveryLoadingRoundQuery } from "../application/queries/get-delivery-loading-round.query.js";
import { Idempotent } from "../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../platform/agent-reads/agent-read.decorator.js";

/** Le jour de service, validé dans sa FORME — le message nomme le paramètre. */
const dayQuerySchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "day attendu au format AAAA-MM-JJ"),
});
type DayQuery = z.infer<typeof dayQuerySchema>;

/**
 * **Le chargement, véhicule par véhicule** — charger, décharger, partir
 * (`documentation/livraisons/tournees/plan-preparation-de-tournee.md`, lot 4, L4-C2,
 * L4-C4, Q14).
 *
 * Sous `delivery_loading` (Q21) — y compris « Partir », rangé sous
 * `/tournees/{id}/depart` parce que c'est la tournée qui part, mais qui est le
 * dernier geste du CHARGEMENT : composer n'ouvre pas le droit de partir. Il
 * n'injecte que les bus.
 *
 * Et les bacs d'un **transfert interne** (lot T3, Q-T4 révisée) : ils se
 * déclarent ICI, au chargement — les commandes du site arrivent en sacs du
 * colisage, et c'est au dépôt qu'on les range dans autant de bacs que
 * nécessaire.
 */
@Controller("admin/delivery")
@AdminSurface("delivery_loading")
export class DeliveryLoadingController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get("loading")
  @AgentRead("Le chargement de toutes les tournées d'un jour")
  day(@Query(new ZodQuery(dayQuerySchema)) query: DayQuery): Promise<DeliveryLoadingDayView> {
    return this.queries.execute<GetDeliveryLoadingDayQuery, DeliveryLoadingDayView>(
      new GetDeliveryLoadingDayQuery(query.day),
    );
  }

  @Get("loading/:roundId")
  @AgentRead("Le chargement d'une tournée : ses bacs, chargés ou non")
  round(@Param("roundId") roundId: string): Promise<DeliveryLoadingRoundView> {
    return this.queries.execute<GetDeliveryLoadingRoundQuery, DeliveryLoadingRoundView>(
      new GetDeliveryLoadingRoundQuery(roundId),
    );
  }

  /** Le plan de chargement (lot 4 bis, v2-5) : il suggère l'ordre de scan, sans l'imposer. */
  @Get("loading/:roundId/plan")
  @AgentRead("L'ordre de chargement conseillé pour une tournée")
  plan(@Param("roundId") roundId: string): Promise<DeliveryLoadingPlanView> {
    return this.queries.execute<GetDeliveryLoadingPlanQuery, DeliveryLoadingPlanView>(
      new GetDeliveryLoadingPlanQuery(roundId),
    );
  }

  @Post("loading/:roundId/bins")
  @Idempotent(
    "charge un bac : rejouée, il est déjà chargé dans cette tournée, l'agrégat rend faux et ni l'écriture ni le journal ne partent",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async load(
    @Param("roundId") roundId: string,
    @Body(new ZodBody(loadDeliveryBinPayloadSchema)) payload: LoadDeliveryBinPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<LoadDeliveryBinCommand, void>(
      new LoadDeliveryBinCommand(roundId, payload, staffUserId),
    );
  }

  @Post("loading/:roundId/bins/:binId/unloading")
  @Idempotent(
    "décharge un bac : rejouée, il n'est plus chargé, l'agrégat rend null et rien n'est écrit",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async unload(@Param("roundId") roundId: string, @Param("binId") binId: string): Promise<void> {
    await this.commands.execute<UnloadDeliveryBinCommand, void>(
      new UnloadDeliveryBinCommand(roundId, binId),
    );
  }

  @Post("rounds/:roundId/departure")
  @Idempotent(
    "par sa propre clé : la version lue de la tournée ; rejouée, le départ l'a fait monter et la requête est refusée (409 DeliveryRoundStaleError)",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async depart(
    @Param("roundId") roundId: string,
    @Body(new ZodBody(departDeliveryRoundPayloadSchema)) payload: DepartDeliveryRoundPayload,
  ): Promise<void> {
    await this.commands.execute<DepartDeliveryRoundCommand, void>(
      new DepartDeliveryRoundCommand(roundId, payload),
    );
  }

  /** Les bacs d'un transfert, annulés compris — la page d'étiquettes (lot T3). */
  @Get("loading/transfers/:transferId/bins")
  @AgentRead("Les bacs d'un transfert interne, pour leurs étiquettes")
  transferBins(@Param("transferId") transferId: string): Promise<DeliveryTransferBinsView> {
    return this.queries.execute<GetDeliveryTransferBinsQuery, DeliveryTransferBinsView>(
      new GetDeliveryTransferBinsQuery(transferId),
    );
  }

  /**
   * Déclare des bacs entiers pour un transfert (lot T3) ; rend leurs
   * identifiants. Un ajout : la clé d'intention de l'écran (`Idempotency-Key`,
   * obligatoire) fait qu'un double clic ne déclare qu'une fois.
   */
  @Post("loading/transfers/:transferId/bins")
  @HttpCode(HttpStatus.CREATED)
  async declareTransferBins(
    @Param("transferId") transferId: string,
    @Body(new ZodBody(declareTransferBinsPayloadSchema)) payload: DeclareTransferBinsPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<DeclaredTransferBinsView> {
    const binIds = await this.commands.execute<DeclareTransferBinsCommand, readonly string[]>(
      new DeclareTransferBinsCommand(
        transferId,
        payload.binTypeId,
        payload.count,
        payload.innerBags,
        staffUserId,
        intentKey,
      ),
    );
    return { binIds };
  }
}
