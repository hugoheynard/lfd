import { addDays, instantToLocal } from "@lfd/contracts";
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
import { InvoicingFloorMissingError } from "../../../domain/errors/monthly-invoice-errors.js";
import { CompanyNamesReader } from "../../../domain/ports/company-names.reader.js";
import { InvoicingFloorReader } from "../../../domain/ports/invoicing-floor.reader.js";
import { BillingFollowsReader } from "../../../domain/ports/monthly-invoicing.reader.js";
import { OrderRowsLock } from "../../../domain/ports/order-rows-lock.js";
import { parsePeriodClosure } from "../../../domain/services/invoicing-closures.js";
import { parisDay } from "../../../domain/services/pending-order-cycle.js";
import { unique } from "../../../application/unique-ids.js";
import { withPendingProposals } from "../../../domain/services/invoice-group-under-lock.js";
import { OrderPointage } from "../../domain/entities/order-pointage.js";
import {
  PointagePayerNotFoundError,
  PointageRefusedError,
} from "../../domain/errors/pointage-errors.js";
import { OrdersPointedEvent } from "../../domain/events/pointage.events.js";
import { OrderPointageRepository } from "../../domain/ports/order-pointage.repository.js";
import { PendingProposalsReader } from "../../domain/ports/pending-proposals.reader.js";
import { PointableOrdersReader } from "../../domain/ports/pointable-orders.reader.js";
import { pointageBatchOf, pointageFaults } from "../../domain/services/pointage-batch.js";
import { PointOrdersCommand } from "./point-orders.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
export const POINT_ORDERS_GESTURE = "accounting.adjustments.point-orders";

/**
 * **Pointer des bons d'un payeur** (`plan-pointage-avant-facture.md`, § 27,
 * P2, corrigé par le § 28).
 *
 * Le lot se juge d'abord (sans doublon, au plus 500), et les arrêts ouverts se
 * demandent à la livraison, hors transaction. Puis UNE transaction :
 *
 * 1. les lignes `orders` du lot verrouillées, triées, par le verrou de
 *    l'émission (`OrderRowsLock`) — une facture qui relit le pointage sous ce
 *    verrou passe avant (le bon est facturé, il n'est plus pointable) ou
 *    après (il est pointé) ;
 * 2. les bons relus dans l'assiette de la facture, et le lot refusé EN
 *    ENTIER si l'un n'y est pas, est d'un autre payeur, ou porte un écart —
 *    une proposition qui attend sa validation comprise (`proposal_pending`) ;
 *    la phrase nomme chaque bon fautif ;
 * 3. les bons déjà pointés ignorés, les autres pointés, et un fait au
 *    journal pour le geste.
 *
 * Une fois par intention. Ne rend rien : l'écran relit la clôture.
 *
 * @throws {PointageBatchInvalidError} lot vide ou trop large.
 * @throws {PointageRefusedError} au moins un bon fautif ; rien n'est pointé.
 */
@CommandHandler(PointOrdersCommand)
export class PointOrdersHandler implements ICommandHandler<PointOrdersCommand, void> {
  constructor(
    private readonly pointable: PointableOrdersReader,
    private readonly follows: BillingFollowsReader,
    private readonly names: CompanyNamesReader,
    private readonly openStops: OpenStopOrdersReader,
    private readonly floors: InvoicingFloorReader,
    private readonly pointages: OrderPointageRepository,
    private readonly proposals: PendingProposalsReader,
    private readonly rows: OrderRowsLock,
    private readonly events: DomainEventPublisher,
    private readonly intents: OncePerIntent,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: PointOrdersCommand): Promise<void> {
    const batch = pointageBatchOf(command.orderIds);
    const closesAt = parsePeriodClosure(command.closesAt);
    await this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: POINT_ORDERS_GESTURE,
        subject: intentSubject(
          command.payerCompanyId,
          closesAt.toISOString(),
          [...batch].sort(),
          command.note.trim(),
        ),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.point(command, { batch, closesAt }, seal),
    );
  }

  private async point(
    command: PointOrdersCommand,
    { batch, closesAt }: { readonly batch: readonly string[]; readonly closesAt: Date },
    seal: () => Promise<void>,
  ): Promise<void> {
    const openStops = await this.openStopsUntilTomorrow();
    const name = (await this.names.companyNames([command.payerCompanyId])).get(
      command.payerCompanyId,
    );
    if (name === undefined) {
      throw new PointagePayerNotFoundError(command.payerCompanyId);
    }
    await this.uow.run(async () => {
      const fresh = await this.pointLocked(command, batch, openStops);
      if (fresh.length > 0) {
        await this.events.publishTraced(
          new OrdersPointedEvent(
            { id: command.payerCompanyId, name },
            closesAt,
            fresh.map((pointage) => pointage.orderReference),
            fresh[0]?.toSnapshot().note ?? "",
          ),
        );
      }
      await seal();
    });
  }

  /**
   * Sous le verrou des lignes `orders` du lot : les bons relus, le lot jugé
   * en entier, les bons pas encore pointés pointés. Rend les pointages neufs.
   */
  private async pointLocked(
    command: PointOrdersCommand,
    batch: readonly string[],
    openStops: ReadonlySet<string>,
  ): Promise<readonly OrderPointage[]> {
    await this.rows.lockAll(batch);
    // Une proposition vivante est un écart : lue sous le verrou des lignes
    // `orders`, sans verrouiller la proposition (la validation la prend avant).
    const found = withPendingProposals(
      await this.pointable.amongIds(batch),
      await this.proposals.pendingAmong(batch),
    );
    const follows = await this.follows.billingFollowsOf(unique(found.map((o) => o.companyId)));
    const payerId = command.payerCompanyId;
    const faults = pointageFaults({ batch, found, follows, payerId, openStops });
    if (faults.length > 0) {
      throw new PointageRefusedError(faults);
    }
    const already = new Set((await this.pointages.liveOf(batch)).map((p) => p.orderId));
    const at = this.clock.now();
    const fresh = found
      .filter((order) => !already.has(order.orderId))
      .map((order) =>
        OrderPointage.point({
          id: this.ids.next(),
          orderId: order.orderId,
          orderReference: order.orderNumber,
          pointedAt: at,
          pointedByStaffId: command.staffUserId,
          note: command.note,
          intentKey: command.intentKey,
        }),
      );
    await this.pointages.add(fresh);
    return fresh;
  }

  /** Les commandes des arrêts ouverts, du plancher de la facture à aujourd'hui compris. */
  private async openStopsUntilTomorrow(): Promise<ReadonlySet<string>> {
    const floor = await this.floors.floor();
    if (floor === null) {
      throw new InvoicingFloorMissingError();
    }
    const tomorrow = addDays(instantToLocal(this.clock.now()).day, 1);
    return new Set(await this.openStops.orderIdsServedBetween(parisDay(floor), tomorrow));
  }
}
