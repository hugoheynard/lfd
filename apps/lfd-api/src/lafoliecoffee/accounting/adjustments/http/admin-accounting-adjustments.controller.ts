import {
  openStopsQuerySchema,
  recordHandoverAdjustmentPayloadSchema,
  recordHandoverBatchPayloadSchema,
  resolveStopAdjustmentPayloadSchema,
  type CreatedIdResponse,
  type OpenStopsQuery,
  type OpenStopsView,
  type RecordHandoverAdjustmentPayload,
  type RecordHandoverBatchPayload,
  type RecordHandoverBatchResponse,
  type RecordHandoverBatchResult,
  type ResolveStopAdjustmentPayload,
} from "@lfd/contracts";
import {
  flowRateQuerySchema,
  type FlowRateQuery,
  type FlowRateView,
  type UnconfirmedDeliveriesView,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { ListUnconfirmedDeliveriesQuery } from "../../application/queries/list-unconfirmed-deliveries.query.js";
import { RecordHandoverAfterTheFactCommand } from "../application/commands/record-handover-after-the-fact.command.js";
import { RecordHandoversAfterTheFactCommand } from "../application/commands/record-handovers-after-the-fact.command.js";
import {
  ResolveStopAfterTheFactCommand,
  type StopAfterTheFactOutcome,
} from "../application/commands/resolve-stop-after-the-fact.command.js";
import { GetFlowRateQuery } from "../application/queries/get-flow-rate.query.js";
import { ListOpenStopsQuery } from "../application/queries/list-open-stops.query.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Surface des **rattrapages de la comptabilité**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`). Sous `b2b_accounting_adjustments` : `GET` demande `:read`,
 * `POST` demande `:write` (déduit du verbe).
 */
@Controller("admin/accounting/adjustments")
@AdminSurface("b2b_accounting_adjustments")
export class AdminAccountingAdjustmentsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * « À constater » : les bons servis avant aujourd'hui que personne n'a
   * constatés — la lecture de la facture du mois, sous le droit de la page.
   */
  @Get("unconfirmed-deliveries")
  @AgentRead("Les bons servis que personne n'a encore constatés, pour l'écran des rattrapages")
  unconfirmedDeliveries(): Promise<UnconfirmedDeliveriesView> {
    return this.queries.execute<ListUnconfirmedDeliveriesQuery, UnconfirmedDeliveriesView>(
      new ListUnconfirmedDeliveriesQuery(),
    );
  }

  /**
   * « Enregistrer le retrait » d'une commande servie que personne n'a
   * constaté : le retrait l'atteste à l'heure déclarée (ou « heure non
   * connue »), la trace s'écrit, la cloche prévient qui tient `:read`. Rend
   * l'id du rattrapage ; l'écran relit la liste. Une fois par intention
   * (`Idempotency-Key`). 409 qui nomme l'empêchement (déjà retirée,
   * annulée…), 400 sur une heure ou un motif hors bornes.
   */
  @Post("orders/:orderId/handover")
  @HttpCode(HttpStatus.CREATED)
  async recordHandover(
    @Param("orderId") orderId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
    @Body(new ZodBody(recordHandoverAdjustmentPayloadSchema))
    payload: RecordHandoverAdjustmentPayload,
  ): Promise<CreatedIdResponse> {
    const id = await this.commands.execute<RecordHandoverAfterTheFactCommand, string>(
      new RecordHandoverAfterTheFactCommand(
        orderId,
        staffUserId,
        intentKey,
        payload.reasonCode,
        payload.reason,
        payload.handedOverAt === null ? null : new Date(payload.handedOverAt),
      ),
    );
    return { id };
  }

  /**
   * « Enregistrer le retrait » de plusieurs commandes d'un coup : un motif et
   * une heure pour le lot (sans heure, chacune à son jour prévu), chaque
   * commande jugée et écrite pour elle seule. 200 dès que le lot est jugé,
   * avec le sort de chacune (`recorded`, `refused` et sa phrase, `in_flight`)
   * dans l'ordre reçu ; 400 sur un lot vide ou de plus de 50 commandes, ou un
   * motif incomplet, sans rien écrire. Une clé d'intention par appel
   * (`Idempotency-Key`) : l'appel rejoué ne réécrit rien.
   */
  @Post("handovers")
  @HttpCode(HttpStatus.OK)
  async recordHandovers(
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
    @Body(new ZodBody(recordHandoverBatchPayloadSchema))
    payload: RecordHandoverBatchPayload,
  ): Promise<RecordHandoverBatchResponse> {
    const results = await this.commands.execute<
      RecordHandoversAfterTheFactCommand,
      readonly RecordHandoverBatchResult[]
    >(
      new RecordHandoversAfterTheFactCommand(
        payload.orderIds,
        staffUserId,
        intentKey,
        payload.reasonCode,
        payload.reason,
        payload.handedOverAt === null ? null : new Date(payload.handedOverAt),
      ),
    );
    return { results };
  }

  /**
   * « Arrêts ouverts » : les arrêts sans sort des tournées parties — rentrées,
   * ou d'un jour passé jamais rentrées —, publiés par la livraison. Paginé ;
   * une taille au-delà du plafond est un 400.
   */
  @Get("open-stops")
  @AgentRead("Les arrêts de livraison restés sans issue dans des tournées parties")
  openStops(
    @Query(new ZodQuery<OpenStopsQuery>(openStopsQuerySchema)) query: OpenStopsQuery,
  ): Promise<OpenStopsView> {
    return this.queries.execute<ListOpenStopsQuery, OpenStopsView>(
      new ListOpenStopsQuery(query.page, query.pageSize, query.q ?? null),
    );
  }

  /**
   * **Le taux de commandes sans rattrapage** de la période `[from, to[`
   * (jours de Paris) : ses comptes, son détail par geste, motif et mode, et
   * la courbe des douze dernières semaines. Une période qui finit avant le
   * jour de mesure se rend « non mesurée ». 400 sur un jour mal écrit, une
   * fin qui ne suit pas le début, ou plus de 400 jours.
   */
  @Get("flow-rate")
  @AgentRead("Le taux de commandes sans rattrapage sur une période, par geste, motif et mode")
  flowRate(
    @Query(new ZodQuery<FlowRateQuery>(flowRateQuerySchema)) query: FlowRateQuery,
  ): Promise<FlowRateView> {
    return this.queries.execute<GetFlowRateQuery, FlowRateView>(
      new GetFlowRateQuery(query.from, query.to),
    );
  }

  /**
   * « Constater l'arrêt » resté ouvert d'une tournée partie, rentrée ou non :
   * remis à la porte (le retrait l'atteste après coup — à l'heure déclarée,
   * sinon au départ de la tournée, « heure non connue »), déjà retiré au
   * comptoir (l'arrêt se clôt), ou rapporté au dépôt (la garde revient au
   * retrait). La trace s'écrit, la cloche prévient qui tient `:read`. Rend
   * l'id du rattrapage ; l'écran relit la liste. Une fois par intention
   * (`Idempotency-Key`). 404 sur un arrêt inconnu ; 409 qui nomme
   * l'empêchement (tournée jamais partie, arrêt déjà clos, commande
   * annulée…) ; 400 sur une heure ou un motif hors bornes.
   */
  @Post("stops/:stopId")
  @HttpCode(HttpStatus.CREATED)
  async resolveStop(
    @Param("stopId") stopId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
    @Body(new ZodBody(resolveStopAdjustmentPayloadSchema))
    payload: ResolveStopAdjustmentPayload,
  ): Promise<CreatedIdResponse> {
    const id = await this.commands.execute<ResolveStopAfterTheFactCommand, string>(
      new ResolveStopAfterTheFactCommand(
        stopId,
        staffUserId,
        intentKey,
        outcomeOf(payload),
        payload.reasonCode,
        payload.reason,
      ),
    );
    return { id };
  }
}

/** L'issue du corps, l'heure d'une remise en instant. */
function outcomeOf(payload: ResolveStopAdjustmentPayload): StopAfterTheFactOutcome {
  return payload.outcome === "handed_over"
    ? {
        outcome: "handed_over",
        handedOverAt: payload.handedOverAt === null ? null : new Date(payload.handedOverAt),
      }
    : { outcome: payload.outcome };
}
