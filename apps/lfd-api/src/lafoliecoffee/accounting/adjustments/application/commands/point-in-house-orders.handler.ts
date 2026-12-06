import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { OpenStopOrdersReader } from "../../../../../delivery/channels/commerce/index.js";
import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  NOTHING_TO_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { CompanyNamesReader } from "../../../domain/ports/company-names.reader.js";
import { OrderRowsLock } from "../../../domain/ports/order-rows-lock.js";
import { OrderPointage } from "../../domain/entities/order-pointage.js";
import {
  InHousePointageRefusedError,
  InHouseRestaurantNotFoundError,
} from "../../domain/errors/in-house-pointage-errors.js";
import { InHouseOrdersPointedEvent } from "../../domain/events/in-house-pointage.events.js";
import { InHouseOrdersReader } from "../../domain/ports/in-house-orders.reader.js";
import { OrderPointageRepository } from "../../domain/ports/order-pointage.repository.js";
import { PendingProposalsReader } from "../../domain/ports/pending-proposals.reader.js";
import { inHousePointageFaults } from "../../domain/services/in-house-pointage.js";
import { pointageBatchOf } from "../../domain/services/pointage-batch.js";
import { InHouseMonth } from "../../domain/value-objects/in-house-month.js";
import { PointInHouseOrdersCommand } from "./point-in-house-orders.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
export const POINT_IN_HOUSE_ORDERS_GESTURE = "accounting.adjustments.point-in-house-orders";

/**
 * **Pointer des commandes d'un restaurant** (plan
 * `plan-commandes-a-zero-et-offertes.md`, § 2.7) — le geste à part du
 * pointage par clôture : il ne lit ni l'assiette, ni le lot, ni les suivis de
 * facturation, et n'emprunte pas `PointOrdersHandler`.
 *
 * Le lot et le mois se jugent d'abord (sans doublon, au plus 500), et les
 * arrêts ouverts du mois se demandent à la livraison, hors transaction. Puis
 * UNE transaction :
 *
 * 1. les lignes `orders` du lot verrouillées (`OrderRowsLock`), comme le
 *    pointage par clôture — un dépointage ou une validation concurrente
 *    passe avant ou après ;
 * 2. les internes du mois relues par leur port, et le lot refusé EN ENTIER si
 *    une commande n'est pas une interne de ce restaurant dans ce mois, n'est
 *    pas remise, est sur un arrêt ouvert ou attend une proposition ;
 * 3. les déjà pointées ignorées, les autres pointées, et un fait au journal
 *    pour le geste.
 *
 * Une fois par intention. Ne rend rien : l'écran relit le mois.
 *
 * @throws {InHouseMonthInvalidError} mois mal écrit.
 * @throws {PointageBatchInvalidError} lot vide ou trop large.
 * @throws {InHouseRestaurantNotFoundError} restaurant inconnu de l'annuaire.
 * @throws {InHousePointageRefusedError} au moins une commande fautive ; rien n'est pointé.
 */
@CommandHandler(PointInHouseOrdersCommand)
export class PointInHouseOrdersHandler implements ICommandHandler<PointInHouseOrdersCommand, void> {
  constructor(
    private readonly inHouse: InHouseOrdersReader,
    private readonly names: CompanyNamesReader,
    private readonly openStops: OpenStopOrdersReader,
    private readonly pointages: OrderPointageRepository,
    private readonly proposals: PendingProposalsReader,
    private readonly rows: OrderRowsLock,
    private readonly events: DomainEventPublisher,
    private readonly intents: OncePerIntent,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: PointInHouseOrdersCommand): Promise<void> {
    const batch = pointageBatchOf(command.orderIds);
    const month = InHouseMonth.of(command.month);
    await this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: POINT_IN_HOUSE_ORDERS_GESTURE,
        subject: intentSubject(
          command.restaurantCompanyId,
          month.key,
          [...batch].sort(),
          command.note.trim(),
        ),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.point(command, { batch, month }, seal),
    );
  }

  private async point(
    command: PointInHouseOrdersCommand,
    { batch, month }: { readonly batch: readonly string[]; readonly month: InHouseMonth },
    seal: () => Promise<void>,
  ): Promise<void> {
    const openStops = new Set(
      await this.openStops.orderIdsServedBetween(month.fromDay, month.toDay),
    );
    const restaurantId = command.restaurantCompanyId;
    const name = (await this.names.companyNames([restaurantId])).get(restaurantId);
    if (name === undefined) {
      throw new InHouseRestaurantNotFoundError(restaurantId);
    }
    await this.uow.run(async () => {
      const fresh = await this.pointLocked(command, { batch, month }, openStops);
      if (fresh.length > 0) {
        await this.events.publishTraced(
          new InHouseOrdersPointedEvent(
            { id: restaurantId, name },
            month.key,
            fresh.map((pointage) => pointage.orderReference),
            fresh[0]?.toSnapshot().note ?? "",
          ),
        );
      }
      await seal();
    });
  }

  /** Sous le verrou des lignes du lot : relues, jugées en entier, pointées. Rend les pointages neufs. */
  private async pointLocked(
    command: PointInHouseOrdersCommand,
    { batch, month }: { readonly batch: readonly string[]; readonly month: InHouseMonth },
    openStops: ReadonlySet<string>,
  ): Promise<readonly OrderPointage[]> {
    await this.rows.lockAll(batch);
    const served = await this.inHouse.servedBetween(month.fromDay, month.toDay);
    const pending = new Set((await this.proposals.pendingAmong(batch)).keys());
    const faults = inHousePointageFaults({
      batch,
      served,
      restaurantId: command.restaurantCompanyId,
      month,
      openStops,
      pending,
    });
    if (faults.length > 0) {
      throw new InHousePointageRefusedError(faults);
    }
    const already = new Set((await this.pointages.liveOf(batch)).map((p) => p.orderId));
    const byId = new Map(served.map((order) => [order.orderId, order]));
    const at = this.clock.now();
    const fresh = batch.flatMap((orderId) => {
      const order = byId.get(orderId);
      return order === undefined || already.has(orderId)
        ? []
        : [
            OrderPointage.point({
              id: this.ids.next(),
              orderId,
              orderReference: order.orderNumber,
              pointedAt: at,
              pointedByStaffId: command.staffUserId,
              note: command.note,
              intentKey: command.intentKey,
            }),
          ];
    });
    await this.pointages.add(fresh);
    return fresh;
  }
}
