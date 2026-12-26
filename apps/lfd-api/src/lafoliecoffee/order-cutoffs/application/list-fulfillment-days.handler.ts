import {
  addDays,
  announcedOrderUntil,
  type FulfillmentDayView,
  instantToLocal,
  NEXT_FULFILLMENT_HORIZON_DAYS,
  nextFulfillmentDay,
} from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../platform/time/clock.js";
import { SaleOperations } from "../../catalog/application/sale-operations.service.js";
import { firstPickupDay } from "../../catalog/domain/operation-days.js";
import { PickupAddressRepository } from "../../pickup-addresses/domain/pickup-address.repository.js";
import { ClosedPlansReader } from "../../../production/channels/commerce/index.js";
import { OrderCutoffSettingsReader } from "../domain/order-cutoff-settings.reader.js";
import { OrderCutoffsInForce } from "../domain/order-cutoffs-in-force.js";
import { sameDayDoorOf, type SameDayDoor, sameDayOpenTo } from "../domain/same-day-doors.js";
import { ShelfTodaySites } from "../domain/shelf-today-sites.js";
import type { ShopAudience } from "../../catalog/domain/ports/catalog.reader.js";
import { notOpenToday, SameDayArticles } from "./same-day-articles.service.js";
import {
  type FulfillmentDaysCaller,
  ListFulfillmentDaysQuery,
} from "./list-fulfillment-days.query.js";

/**
 * **Quelle journée l'écran de commande peut proposer**, point par point.
 *
 * Depuis le 2026-10-21, seule la règle générale existe : la journée ne diffère
 * plus d'un point à l'autre que par une opération datée. La forme par point
 * reste — la boutique la lit, et rien ne gagne à la casser.
 *
 * 🔴 Le front la calculait lui-même : « demain », depuis `new Date()`, c'est-à-
 * dire depuis **l'horloge du navigateur du client**. Deux fautes en une — la
 * journée du fournil n'est pas celle d'un poste mal réglé, et « demain » ne
 * regardait aucune heure limite, donc proposait des journées que la commande
 * allait refuser après coup.
 *
 * Le calcul appartient au serveur parce que l'heure appartient au serveur : le
 * `Clock` est la seule source de temps, ici comme dans le refus.
 *
 * ⚠️ Ce que cette lecture rend **ouvre un écran, elle n'autorise rien**. Elle ne
 * connaît que les règles du commerce ; un article peut porter la sienne, et
 * c'est `ensureWithinOrderCutoff`, panier en main, qui tranche. Les deux ne
 * peuvent pas se contredire en silence — celle-ci ne refuse jamais.
 *
 * Un panier qui porte une bûche ne se voit proposer que des jours de retrait
 * de son opération (D6 du plan des opérations datées) : la journée rendue est
 * la première qui tient À LA FOIS dans les délais du commerce et dans ces
 * jours-là, ou `null`. Là encore, `ensureWithinOperation` reste l'autorité.
 *
 * Depuis le lot O3 (`plan-reglages-commandes.md`, §8, 2026-10-14) : les règles
 * EN VIGUEUR (aucune quand l'heure limite générale est désactivée), et les
 * journées dont le plan du fournil est arrêté sont sautées — la passation les
 * refuserait —, comme aujourd'hui quand le réglage « jour même » ne l'autorise
 * pas (§8.3). Une journée d'opération repoussée sur un plan arrêté n'est pas
 * resautée : cas d'école (une opération ouvre loin devant, un plan s'arrête la
 * veille), et la passation reste l'autorité.
 *
 * Depuis le lot L4 du circuit du jour J (`jour-meme-sur-stock.md`) :
 * le réglage « jour même » se lit par clientèle (`sameDayOpenTo`), et un plan
 * d'aujourd'hui ARRÊTÉ n'éteint plus aujourd'hui partout — un point qui a
 * encore un créneau pour cette clientèle et du stock pour tout le panier le
 * propose, sans heure limite (`orderUntil: null` : la passation sur stock
 * n'en oppose aucune). La livraison, elle, ne se prend jamais sur la vitrine.
 *
 * Depuis le bâti des restes (même plan, 2026-11-02) : la porte d'un client
 * reconnu vient de SA société (`sameDayDoorOf`, comme la passation), jamais
 * de l'audience annoncée — un pro qui annonçait `public` lisait le réglage
 * des particuliers. Seul l'anonyme dit son audience.
 *
 * La sélection du jour même (décidé par Hugo le 2026-12-26) : un panier d'un
 * particulier qui porte un article hors sélection ne se voit pas proposer
 * aujourd'hui, et la réponse nomme ces articles (`notToday`) — seulement là où
 * aujourd'hui aurait été rendu sans eux.
 */
@QueryHandler(ListFulfillmentDaysQuery)
export class ListFulfillmentDaysHandler implements IQueryHandler<
  ListFulfillmentDaysQuery,
  readonly FulfillmentDayView[]
> {
  constructor(
    private readonly cutoffs: OrderCutoffsInForce,
    private readonly pickups: PickupAddressRepository,
    private readonly clock: Clock,
    private readonly sale: SaleOperations,
    private readonly plans: ClosedPlansReader,
    private readonly settings: OrderCutoffSettingsReader,
    private readonly shelf: ShelfTodaySites,
    private readonly articles: SameDayArticles,
  ) {}

  async execute(query: ListFulfillmentDaysQuery): Promise<readonly FulfillmentDayView[]> {
    const now = this.clock.now();
    const today = instantToLocal(now).day;
    const door = doorOf(query.caller);
    const audience = audienceOf(door);
    const [rules, points, windows, closed, settings] = await Promise.all([
      this.cutoffs.list(),
      this.pickups.list(null),
      this.sale.pickupRangesOf(query.cartSkus, audience),
      this.plans.closedBetween(today, addDays(today, NEXT_FULFILLMENT_HORIZON_DAYS)),
      this.settings.current(),
    ]);
    // Aujourd'hui n'est proposé que si le réglage l'ouvre à cette clientèle
    // (§8.3, par clientèle depuis L4) ; plan arrêté, seulement sur la vitrine.
    const openSkus = await this.articles.openTo(door, settings.sameDayPublicSelection, now);
    const notToday = notOpenToday(openSkus, query.cartSkus);
    // Une sélection dont plus rien ne se vend aujourd'hui ferme aujourd'hui.
    const sameDayOpen = sameDayOpenTo(settings, door) && openSkus?.size !== 0;
    const unavailable = new Set(sameDayOpen ? closed : [...closed, today]);
    const shelfSites =
      sameDayOpen && closed.includes(today)
        ? await this.shelf.sellingToday({
            day: today,
            door,
            siteIds: points.map((point) => point.id),
            cartSkus: query.cartSkus,
            openSkus,
          })
        : new Set<string>();
    const withoutToday = new Set([...unavailable, today]);
    // `orderUntil` : la limite ANNONCÉE de la journée rendue (2026-10-21), grâce
    // non comprise — la boutique prévient avant le « trop tard ».
    const dayOf = (pickupAddressId: string | null, withToday: boolean): FulfillmentDayView => {
      // Sur la vitrine : aujourd'hui, si le panier n'est pas tenu à d'autres jours.
      if (withToday && pickupAddressId !== null && shelfSites.has(pickupAddressId)) {
        if (firstPickupDay(today, windows) === today) {
          return { pickupAddressId, date: today, orderUntil: null };
        }
      }
      const date = firstPickupDay(
        nextFulfillmentDay(
          rules,
          now,
          NEXT_FULFILLMENT_HORIZON_DAYS,
          withToday ? unavailable : withoutToday,
        ),
        windows,
      );
      return {
        pickupAddressId,
        date,
        orderUntil: announcedOrderUntil(rules, date),
      };
    };
    // Aujourd'hui serait rendu, mais un article du panier n'y est pas ouvert :
    // la journée suivante, avec les articles qui la repoussent.
    const servedDayOf = (pickupAddressId: string | null): FulfillmentDayView => {
      const served = dayOf(pickupAddressId, true);
      return notToday.length === 0 || served.date !== today
        ? served
        : { ...dayOf(pickupAddressId, false), notToday };
    };
    // Le défaut EN TÊTE et toujours présent : c'est la journée de la livraison,
    // qui ne vise aucun point. Une réponse qui ne listerait que les points
    // laisserait le chemin livraison sans date, donc à réinventer côté écran.
    return [servedDayOf(null), ...points.map((point) => servedDayOf(point.id))];
  }
}

/** La porte du circuit : l'audience annoncée par l'anonyme, la société du reconnu. */
function doorOf(caller: FulfillmentDaysCaller): SameDayDoor {
  if (caller.kind === "anonymous") {
    return caller.audience === "pro" ? "pro_online" : "public_online";
  }
  return sameDayDoorOf(caller.companyId, false);
}

/** La clientèle des opérations datées, tirée de la même porte. */
function audienceOf(door: SameDayDoor): ShopAudience {
  return door === "public_online" ? "public" : "pro";
}
