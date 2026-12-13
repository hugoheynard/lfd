import type { StaffPermissionHolders } from "../../staff/directory/domain/staff-permission-holders.js";
import { driverAccessNow } from "./delivery-driver-support.js";
import type { GpsPoint } from "@lfd/contracts";

import type { DurablePublisher } from "../../platform/outbox/durable-publisher.js";
import type { Clock } from "../../platform/time/clock.js";
import type {
  DeliveryOrdersReader,
  LooseLoadOrdersReader,
  TransferOrderContentsReader,
} from "../channels/commerce/index.js";
import {
  type DepartureHoldsReader,
  DeliveryRoundDepartedFact,
} from "../channels/handover/index.js";
import type { DeliveryRound } from "../domain/entities/delivery-round.js";
import { looseLoadStateOf, type StopReadiness } from "../domain/entities/departure-readiness.js";
import { departedStopsOf, refuseHeldOrders } from "../domain/entities/departure-sheet.js";
import type { StopLoading } from "../domain/entities/stop-loading.js";
import { DeliveryRoundDepartedEvent } from "../domain/events/delivery-loading.events.js";
import type { InternalTransfer } from "../domain/entities/internal-transfer.js";
import type { DeliveryRoundRepository } from "../domain/ports/delivery-round.repository.js";
import type { InternalTransferRepository } from "../domain/ports/internal-transfer.repository.js";
import { TransferDepartedFact } from "../channels/commerce/transfer-departed.fact.js";
import { loadTransfer } from "./internal-transfer-support.js";
import { itemContentsOf } from "./transfer-contents.js";
import type { TransferResupplyContents } from "./transfer-resupply-contents.js";
import type { DepartedStopRepository } from "../domain/ports/departed-stop.repository.js";
import type { DoorstepSettingsReader } from "../domain/ports/doorstep-settings.reader.js";
import type { StopLoadingRepository } from "../domain/ports/stop-loading.repository.js";
import { ArrestedPlanHold } from "../../production/channels/delivery/index.js";
import { refuseReopenedPlan } from "./reopened-plan-support.js";

/** Les ports du départ — ceux des deux portes (chargeur et livreur). */
export interface DepartureDeps {
  readonly rounds: DeliveryRoundRepository;
  readonly loadings: StopLoadingRepository;
  readonly departedStops: DepartedStopRepository;
  readonly orders: DeliveryOrdersReader;
  /** Les commandes sur stock, qui partent en vrac : chargées sans bac. */
  readonly loose: LooseLoadOrdersReader;
  readonly holds: DepartureHoldsReader;
  readonly doorstepSettings: DoorstepSettingsReader;
  readonly clock: Clock;
  readonly durable: DurablePublisher;
  /** Qui tient quoi, maintenant : le livreur affecté doit encore pouvoir livrer. */
  readonly holders: StaffPermissionHolders;
  /** Les transferts internes des arrêts de transfert (lot T1). */
  readonly transfers: InternalTransferRepository;
  /** Le contenu de leurs commandes, pour figer le manifeste au départ. */
  readonly contents: TransferOrderContentsReader;
  /** Le contenu de leurs réassorts — l'emballé si la fiche est close (R3c). */
  readonly resupplies: TransferResupplyContents;
  /** Le plan de la journée, tenu contre la réouverture (2026-11-02). */
  readonly plan: ArrestedPlanHold;
}

/**
 * **Partir, puis figer** — la suite commune aux deux portes du départ
 * (`DepartDeliveryRoundHandler` du chargeur, `DepartMyRoundHandler` du
 * livreur, plan « Ma tournée », MT-D3 v2). Elles partagent ceci et le domaine,
 * pas leur handler : chacune charge la tournée à sa façon — avec ou sans mur
 * — dans SA transaction, et vérifie la version.
 *
 * Les étapes, dans l'ordre où elles s'exécutent :
 *
 * - **tenir le plan** — le plan de la journée est tenu (`ArrestedPlanHold`)
 *   et un plan rouvert refuse, avant toute écriture (2026-11-02) ;
 * - **revérifier le livreur** — le livreur affecté doit ENCORE tenir les deux
 *   droits, conduire et les gestes à la porte (Hugo, 2026-10-07, audit § 3.3) :
 *   affecté avec les deux, puis privé de l'un, il partait et prenait 403 au
 *   premier arrêt. Une tournée sans livreur part comme avant ;
 * - **verrouiller le chargement** — les lignes de chargement APRÈS la tournée ;
 * - **partir** — la tournée refuse ou part (`depart`) ;
 * - **figer les arrêts** — pour chaque arrêt, la feuille du commerce, son rang
 *   de passage et son point GPS du carnet (MT-D5 v2), lus à cet instant — et
 *   la décision réglée d'avance à la porte, résolue avec le réglage global
 *   (B3 bis) : une tournée partie ne change plus de règle ;
 * - **refuser une retenue** — une commande retenue au contrôle qualité arrête
 *   tout, en nommant l'arrêt (`a-la-porte.md`, BQ), lue au retrait, dans la
 *   transaction ;
 * - **faire partir les transferts** — chaque transfert interne de la tournée
 *   part avec elle et fige son manifeste (plan du transfert interne, §5, lot
 *   T1), dans la même transaction. Ses commandes ne sont ni dans les feuilles,
 *   ni dans les retenues, ni dans le fait de départ : ce sont des retraits ;
 * - **écrire le fait durable** — `delivery.round_departed` dans la boîte
 *   d'envoi, dans la même transaction (`plan-depart-durable.md`, DD1) : ici et
 *   pas dans les handlers, pour qu'aucune des deux portes ne l'oublie. Le
 *   retrait (la garde) et le commerce (le courriel) s'y abonnent.
 *
 * À appeler DANS l'unité de travail, la tournée déjà chargée et verrouillée.
 * Rend le fait de JOURNAL du départ : c'est au handler de le publier, dans sa
 * transaction (`lint:journal-tracked` lit l'appel dans le handler).
 */
export async function departAndFreeze(
  round: DeliveryRound,
  deps: DepartureDeps,
): Promise<DeliveryRoundDepartedEvent> {
  // Avant toute écriture : un plan rouvert ne fait partir personne.
  await refuseReopenedPlan(deps.plan, round.serviceDay);
  if (round.driverStaffId !== null) {
    (await driverAccessNow(deps.holders)).ensureCanDeliver(round.driverStaffId, round.vehicleName);
  }
  const loadings = await deps.loadings.forRound(round);
  const [sheets, points, held, globalRule, loose] = await Promise.all([
    deps.orders.departureSheetsOf(round.orderIds),
    deps.orders.stopPointsOf(round.orderIds),
    deps.holds.heldOrders(round.orderIds),
    deps.doorstepSettings.current(),
    deps.loose.looseAmong(round.orderIds),
  ]);
  const transfers = await loadTransfers(deps.transfers, round.transferIds);
  const references = new Map([
    ...sheets.map((sheet) => [sheet.orderId, sheet.reference] as const),
    ...transfers.map((transfer) => [transfer.id, `→ ${transfer.siteLabel}`] as const),
  ]);
  const at = deps.clock.now();
  const received = new Set(transfers.filter((t) => t.status === "received").map((t) => t.id));
  round.depart(at, readinessOf(loadings, references, { received, loose }));
  const gps = new Map<string, GpsPoint | null>(points.map((point) => [point.orderId, point.gps]));
  const departed = departedStopsOf(round, at, sheets, gps, globalRule);
  refuseHeldOrders(round, sheets, held);
  await deps.rounds.save(round);
  await deps.departedStops.record(departed);
  await departTransfers(transfers, at, round.driverStaffId, deps);
  await deps.durable.publish(
    new DeliveryRoundDepartedFact(round.id, round.serviceDay, at, round.shipments).durableFact(),
  );
  return new DeliveryRoundDepartedEvent(round, liveBinCount(loadings));
}

/** Ce qui part sans bac à charger : les transferts reçus, les commandes en vrac. */
export interface BinlessDepartures {
  /** Les transferts déjà REÇUS à la main (lot T2). */
  readonly received: ReadonlySet<string>;
  /** Les commandes sur stock, prises sur la vitrine (`LooseLoadOrdersReader`). */
  readonly loose: ReadonlySet<string>;
}

/**
 * Ce que « Partir » sait de chaque arrêt. Un transfert déjà REÇU à la main
 * n'a plus rien à charger : son arrêt part sans effet, et le départ ne lève
 * jamais à cause de lui (B2 du §12.3). Une commande en vrac sans bac est
 * chargée (`looseLoadStateOf`) ; un bac qu'on lui a déclaré se charge quand
 * même.
 */
export function readinessOf(
  loadings: readonly StopLoading[],
  references: ReadonlyMap<string, string>,
  binless: BinlessDepartures,
): readonly StopReadiness[] {
  return loadings.map((loading) => {
    const { subject } = loading;
    const received = subject.kind === "transfer" && binless.received.has(subject.transferId);
    const loose = subject.kind === "order" && binless.loose.has(subject.orderId);
    return {
      stopId: loading.stopId,
      reference: references.get(subjectIdOf(loading)) ?? subjectIdOf(loading),
      state: received ? "loaded" : looseLoadStateOf(loading.state, loose),
      binsToRedo: received ? [] : loading.binsToRedo,
    };
  });
}

/** Les bacs non annulés qui partent — tous chargés, puisque la tournée est partie. */
function liveBinCount(loadings: readonly StopLoading[]): number {
  return loadings.reduce((sum, loading) => sum + loading.liveBinCount, 0);
}

function subjectIdOf(loading: StopLoading): string {
  const { subject } = loading;
  return subject.kind === "order" ? subject.orderId : subject.transferId;
}

async function loadTransfers(
  repository: InternalTransferRepository,
  ids: readonly string[],
): Promise<readonly InternalTransfer[]> {
  const transfers: InternalTransfer[] = [];
  for (const id of ids) {
    transfers.push(await loadTransfer(repository, id));
  }
  return transfers;
}

/**
 * Les transferts partent avec la tournée et figent leur manifeste. Un
 * transfert déjà parti n'écrit rien : le premier départ fait foi. Chaque
 * transfert qui part écrit son fait durable (R4d) : ses réassorts sont partis.
 */
async function departTransfers(
  transfers: readonly InternalTransfer[],
  at: Date,
  driverStaffId: string | null,
  deps: DepartureDeps,
): Promise<void> {
  if (transfers.length === 0) {
    return;
  }
  const contents = await itemContentsOf(deps.contents, deps.resupplies, transfers);
  for (const transfer of transfers) {
    if (transfer.depart(at, contents)) {
      await deps.transfers.save(transfer);
      await deps.durable.publish(
        new TransferDepartedFact(
          transfer.id,
          transfer.siteId,
          transfer.serviceDay,
          at,
          driverStaffId,
          transfer.resupplyIds,
        ).durableFact(),
      );
    }
  }
}
