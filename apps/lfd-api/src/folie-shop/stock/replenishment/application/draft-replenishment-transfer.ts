import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { StockGestureLock } from "../../shared/domain/ports/stock-gesture-lock.js";
import { TransferDrafter } from "../../transfer/application/transfer-drafter.js";
import { assertRoute } from "../../transfer/domain/services/transfer-route.js";
import { NothingToReplenishError } from "../domain/errors/replenishment-errors.js";
import { ReplenishmentNeedsReader } from "../domain/ports/replenishment-needs.reader.js";
import { proposeReplenishment } from "../domain/services/replenishment-proposal.js";

/**
 * Un seul verrou pour tous les trajets : deux boutiques se partagent les
 * mêmes pièces, et un verrou par trajet les laisserait les prendre deux fois.
 */
const REPLENISHMENT = "replenishment";
/** Un trajet porte autant de lignes que la boutique a d'articles à remonter. */
const DRAFT_TIMEOUT_MS = 30_000;

export interface ReplenishmentRoutePayload {
  readonly originLocationId: string;
  readonly destinationLocationId: string;
}

export class DraftReplenishmentTransferCommand {
  constructor(
    readonly payload: ReplenishmentRoutePayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Met un trajet proposé en **brouillon de transfert**, et rend son
 * identifiant (`plan-stock.md`, § 10.1). Les quantités se recalculent ici :
 * une proposition lue il y a dix minutes a pu être prise par quelqu'un.
 * L'équipe relit et corrige le brouillon, puis le prépare.
 *
 * @throws {HostedRouteError} vers l'en-ligne hébergé : on alloue.
 * @throws {NothingToReplenishError} un autre brouillon a déjà tout pris.
 *
 * @sans-journal l'ouverture du transfert s'inscrit elle-même au journal
 * (`folie_shop_transfer.drafted`).
 */
@CommandHandler(DraftReplenishmentTransferCommand)
export class DraftReplenishmentTransferHandler implements ICommandHandler<
  DraftReplenishmentTransferCommand,
  string
> {
  constructor(
    private readonly needs: ReplenishmentNeedsReader,
    private readonly locations: StockLocationRepository,
    private readonly drafter: TransferDrafter,
    private readonly lock: StockGestureLock,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: DraftReplenishmentTransferCommand): Promise<string> {
    const { payload, staffUserId, intentKey } = command;
    return this.intents.runSealed(
      {
        actorId: staffUserId,
        key: intentKey,
        gesture: "folie-shop.stock-replenishment.draft",
        subject: intentSubject("folie-shop-stock-replenishment", payload),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(
          async () => {
            const id = await this.draft(payload);
            await seal(id);
            return id;
          },
          { timeoutMs: DRAFT_TIMEOUT_MS },
        ),
    );
  }

  private async draft(payload: ReplenishmentRoutePayload): Promise<string> {
    await this.lock.hold(REPLENISHMENT);
    const origin = await requireLocation(this.locations, payload.originLocationId);
    const destination = await requireLocation(this.locations, payload.destinationLocationId);
    assertRoute(origin, destination);
    const { short, offers } = await this.needs.read();
    const route = proposeReplenishment(short, offers).routes.find(
      (candidate) =>
        candidate.kind === "transfer" &&
        candidate.origin.id === origin.id &&
        candidate.destination.id === destination.id,
    );
    if (route === undefined) {
      throw new NothingToReplenishError(origin.name, destination.name);
    }
    return this.drafter.draft({
      ...payload,
      expectedArrivalOn: null,
      lines: route.lines.map(({ sku, quantity }) => ({ sku, quantity })),
    });
  }
}
