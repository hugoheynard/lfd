import type { StaffEntryShortcut, StaffOrderSupply } from "@lfd/contracts";
import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { DepartureSiteReader } from "../../../../delivery/channels/commerce/index.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  sameDayDoorOf,
  sameDayOpenTo,
  type SameDayDoor,
} from "../../../order-cutoffs/domain/same-day-doors.js";
import { DayShelfStock } from "../../../resupply/application/day-shelf-stock.js";
import { CounterImmediateWithoutStock } from "../../../resupply/domain/counter-immediate-without-stock.js";
import { ShelfStockLock } from "../../../resupply/domain/shelf-stock-lock.js";
import type { Order } from "../../domain/entities/order.js";
import { SameDayOrderClosedError } from "../../domain/errors/same-day-order-closed.error.js";
import {
  NoPickupLeftTodayError,
  type ShelfStockShortError,
} from "../../domain/errors/shelf-circuit-errors.js";
import { SameDayOrderReader } from "../../domain/ports/same-day-order.reader.js";
import { SiteDaySettingsReader } from "../../domain/ports/site-day-settings.reader.js";
import { staffSupplyOf } from "../../domain/services/order-supply-rules.js";
import {
  ensureShelfRevisionCovered,
  ensureShelfStockCovers,
  pickupLeftToday,
  shelfStockShortfallOf,
  type ShelfClaim,
} from "../../domain/services/shelf-circuit.js";
import {
  COMMERCIAL_ENTRY,
  PLANNED_SUPPLY,
  type OrderEntryOrigin,
  type OrderSupplyDecision,
  type ShelfDeliverySource,
} from "../../domain/value-objects/order-supply.js";
import { OrderPlanGate } from "./order-plan-gate.service.js";
import type { OrderParties } from "./order-parties.js";

/**
 * **Le circuit du jour J à la passation** (plan
 * `documentation/limites-de-commande/jour-meme-sur-stock.md`,
 * §11.2, §12, lot L4) : décider d'où vient la marchandise, puis garder ce qui
 * limite une commande prise sur la vitrine — sa clientèle, les créneaux
 * restants de son point, et le reste en vitrine sous le verrou du stock.
 *
 * 🔴 **Le verrou du stock et celui de la journée ne sont jamais tenus
 * ensemble** (`ShelfStockLock`, §11.2) : une commande `shelf` ne passe pas
 * par `OrderPlanGate.hold`, une commande `planned` ne passe pas par
 * {@link hold}. `OrderDrafting.holdSupply` choisit l'un OU l'autre.
 */
@Injectable()
export class ShelfCircuit {
  constructor(
    private readonly plans: OrderPlanGate,
    private readonly sameDay: SameDayOrderReader,
    private readonly sites: SiteDaySettingsReader,
    private readonly lock: ShelfStockLock,
    private readonly stock: DayShelfStock,
    private readonly clock: Clock,
    private readonly withoutStock: CounterImmediateWithoutStock,
    private readonly departure: DepartureSiteReader,
  ) {}

  /**
   * **Le serveur décide la marque** (§11.1, Hugo 2026-11-02) :
   *
   * - l'équipe : ce que l'écran envoie (`planned` par défaut — le raccourci
   *   « Retrait immédiat » envoie `shelf` et `immediate_pickup`, lot L6 ;
   *   un raccourci sans `shelf` est refusé, {@link staffSupplyOf}). Une
   *   `shelf` du commercial, sans raccourci, porte le point de départ des
   *   tournées, lu ici : c'est la vitrine d'où part une livraison sur stock ;
   * - un client : `shelf` pour AUJOURD'HUI sur un plan ARRÊTÉ — aujourd'hui
   *   ne se fabrique plus pour lui. Plan ouvert (pas encore arrêté, ou
   *   rouvert) : `planned`, le fournil la prend.
   *
   * La marque `shelf` porte « aujourd'hui » : l'agrégat refuse une autre
   * journée (`ensureSupplyFits`).
   *
   * @throws {EntryShortcutOffShelfError} l'équipe envoie un raccourci sans `shelf`.
   */
  async decide(
    parties: Pick<OrderParties, "placedByStaffId">,
    day: string | null,
    requested: StaffOrderSupply | undefined,
    shortcut: StaffEntryShortcut | undefined,
    // D'où vient la saisie de l'équipe ; `null` pour le client.
    entryOrigin: OrderEntryOrigin | null,
  ): Promise<OrderSupplyDecision> {
    const today = this.plans.today();
    if (parties.placedByStaffId !== null) {
      return staffSupplyOf(
        requested,
        shortcut,
        today,
        await this.deliveryOf(requested, shortcut, entryOrigin),
      );
    }
    if (day !== today || !(await this.plans.isClosed(today))) {
      return PLANNED_SUPPLY;
    }
    return shelfOn(today);
  }

  /**
   * La porte de la livraison sur stock : la saisie du COMMERCIAL sur la
   * vitrine, sans « Retrait immédiat » — la seule qui la reçoit, le point de
   * départ n'est lu que là. Le comptoir sert le client qui est devant lui :
   * une livraison n'y a pas de sens.
   */
  private async deliveryOf(
    requested: StaffOrderSupply | undefined,
    shortcut: StaffEntryShortcut | undefined,
    entryOrigin: OrderEntryOrigin | null,
  ): Promise<ShelfDeliverySource | undefined> {
    if (requested !== "shelf" || shortcut !== undefined || entryOrigin !== COMMERCIAL_ENTRY) {
      return undefined;
    }
    return { departureSiteId: await this.departure.currentSiteId() };
  }

  /**
   * Les gardes du circuit, à la place de l'arrêt du plan et de l'heure
   * limite (§11.1) : la porte est ouverte par le réglage, et le point sert
   * encore aujourd'hui (§12 bloquant 3). Sans verrou : un refus tôt.
   *
   * @throws {SameDayOrderClosedError} le réglage ne l'ouvre pas à cette clientèle.
   * @throws {NoPickupLeftTodayError} le point n'a plus de créneau aujourd'hui pour elle.
   */
  async ensureOpen(parties: OrderParties, siteId: string | null): Promise<void> {
    const refusal = await this.refusalFor(doorOf(parties), siteId);
    if (refusal !== null) {
      throw refusal;
    }
  }

  /**
   * Le refus des gardes du circuit pour cette porte, sans le lever — `null`
   * quand elle est ouverte. Partagé par la passation ({@link ensureOpen}) et
   * par la révision d'une commande sur stock, qui en fait aussi un verdict
   * d'écran (lot L5).
   *
   * 🔴 **Le comptoir est toujours ouvert** (Hugo, 2026-11-26) : le « Retrait
   * immédiat » est le recours de l'équipe pour les cas particuliers, il ne
   * dépend ni du réglage « jour même » ni des créneaux restants. Les portes
   * en ligne, elles, suivent le réglage.
   */
  async refusalFor(
    door: SameDayDoor,
    siteId: string | null,
  ): Promise<SameDayOrderClosedError | NoPickupLeftTodayError | null> {
    if (door === "counter") {
      return null;
    }
    const today = this.plans.today();
    if (!sameDayOpenTo(await this.sameDay.settings(), door)) {
      return new SameDayOrderClosedError(today);
    }
    const site =
      siteId === null ? null : ((await this.sites.forDay(today, [siteId])).get(siteId) ?? null);
    if (!pickupLeftToday(door, site, instantToLocal(this.clock.now()).time)) {
      return new NoPickupLeftTodayError(site?.label ?? null);
    }
    return null;
  }

  /**
   * **La vitrine tenue pour la commande qu'on écrit** — à appeler en PREMIER
   * dans la transaction qui la persiste, avant le bon de fidélité et la
   * ligne `orders` (§12, sérieux : l'ordre dans `persist`). Prend le verrou
   * du stock de son point, relit le reste, et refuse ce qu'il ne couvre pas :
   * de deux passations sur le dernier article, la seconde attend la première
   * et voit son prélèvement.
   *
   * @returns `false` pour une commande fabriquée : rien n'est tenu ici.
   * @throws {ShelfStockShortError} le reste ne couvre pas une ligne.
   * @throws {NoPickupLeftTodayError} la commande n'a pas de site à décompter.
   */
  async hold(order: Order): Promise<boolean> {
    const claim = order.shelfClaim;
    if (claim === null) {
      return false;
    }
    const siteId = siteOf(claim);
    await this.lock.lock(claim.serviceDay, siteId);
    if (!(await this.passesWithoutStock(claim))) {
      ensureShelfStockCovers(claim.lines, await this.stock.at(siteId, claim.serviceDay));
    }
    return true;
  }

  /**
   * **Le reste couvre-t-il la commande, au moment du calcul ?** — le jugement
   * de {@link hold}, par la même prise et le même prédicat, SANS verrou ni
   * refus levé : ce que l'estimation de la saisie dit en avertissement (plan
   * `documentation/commandes/passation/commande-passee-par-l-equipe.md`, § 8). La
   * passation reste seule juge, sous verrou.
   *
   * @returns `null` pour une commande fabriquée, ou quand le reste couvre.
   */
  async stockShortfallOf(
    order: Order,
  ): Promise<ShelfStockShortError | NoPickupLeftTodayError | null> {
    const claim = order.shelfClaim;
    if (claim === null) {
      return null;
    }
    if (claim.siteId === null) {
      return new NoPickupLeftTodayError(null);
    }
    if (await this.passesWithoutStock(claim)) {
      return null;
    }
    return shelfStockShortfallOf(claim.lines, await this.stock.at(claim.siteId, claim.serviceDay));
  }

  /**
   * **La vitrine tenue pour une révision** (plan du jour J, §13, lot L5) : le
   * même verrou que la passation, pris APRÈS celui de la ligne `orders` —
   * jamais avec celui de la journée. Le reste relu compte encore `before` ;
   * seules les hausses de `after` y sont jugées ({@link ensureShelfRevisionCovered}).
   *
   * @throws {ShelfStockShortError} une hausse dépasse ce qui reste.
   * @throws {NoPickupLeftTodayError} la commande n'a pas de site à décompter.
   */
  async holdRevision(before: ShelfClaim, after: ShelfClaim): Promise<void> {
    if (before.siteId === null) {
      throw new NoPickupLeftTodayError(null);
    }
    await this.lock.lock(before.serviceDay, before.siteId);
    if (await this.passesWithoutStock(before)) {
      return;
    }
    ensureShelfRevisionCovered(
      before.lines,
      after.lines,
      await this.stock.at(before.siteId, before.serviceDay),
    );
  }

  /**
   * **Cette porte vend-elle sans vérifier le stock reçu, à ce point ?** Deux
   * réglages : l'équipe, au comptoir ou par le commercial (décidé par Hugo le
   * 2026-12-13), et les particuliers en ligne (2026-12-26). Un pro en ligne est
   * toujours jugé sur le stock.
   */
  async sellsWithoutStock(door: SameDayDoor, siteId: string): Promise<boolean> {
    switch (door) {
      case "counter":
        return this.withoutStock.allowsAt(siteId);
      case "public_online":
        return this.withoutStock.allowsPublicOnlineAt(siteId);
      case "pro_online":
        return false;
    }
  }

  /**
   * La même question, pour une prise.
   * Le verrou reste pris par l'appelant et le prélèvement reste compté : le
   * reste du jour peut devenir négatif, et la Supervision le montre.
   */
  private async passesWithoutStock(claim: ShelfClaim): Promise<boolean> {
    if (claim.siteId === null) {
      return false;
    }
    const online = claim.particular ? "public_online" : "pro_online";
    return this.sellsWithoutStock(claim.byStaff ? "counter" : online, claim.siteId);
  }

  /**
   * Le sort d'un pro sans crédit au comptoir (Q7) : `true` quand le réglage
   * le refuse, `false` quand il l'envoie au lien de paiement.
   */
  async refusesWithoutCredit(): Promise<boolean> {
    return (await this.sameDay.settings()).sameDayProWithoutCredit === "refuse";
  }
}

function shelfOn(today: string): OrderSupplyDecision {
  return { supply: "shelf", today, entryShortcut: null };
}

/**
 * Le site dont la vitrine se décompte.
 *
 * @throws {NoPickupLeftTodayError} un point sans site ne porte aucun stock : jamais un reste inventé.
 */
function siteOf(claim: ShelfClaim): string {
  if (claim.siteId === null) {
    throw new NoPickupLeftTodayError(null);
  }
  return claim.siteId;
}

function doorOf(parties: OrderParties): SameDayDoor {
  return sameDayDoorOf(parties.companyId, parties.placedByStaffId !== null);
}
