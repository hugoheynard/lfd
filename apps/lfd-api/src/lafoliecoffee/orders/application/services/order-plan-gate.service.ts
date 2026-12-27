import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import {
  ClosedPlansReader,
  PlanAdmissionDesk,
  PlanAwaitingArrestReader,
  ServiceDay,
} from "../../../../production/channels/commerce/index.js";
import type { Instant } from "../../../../platform/context/request-context.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  notOpenToday,
  SameDayArticles,
} from "../../../order-cutoffs/application/same-day-articles.service.js";
import { type SameDayDoor, sameDayOpenTo } from "../../../order-cutoffs/domain/same-day-doors.js";
import { SameDayArticleClosedError } from "../../domain/errors/same-day-article-closed.error.js";
import { SameDayOrderClosedError } from "../../domain/errors/same-day-order-closed.error.js";
import { SameDayOrderReader } from "../../domain/ports/same-day-order.reader.js";

/**
 * **L'arrêt du plan, lu pour la passation** (plan
 * `documentation/commandes/passation/plan-reglages-commandes.md`, §8 point 3, §8.1 S5 et
 * §8.3, lot O3) — client, boutique et saisie de l'équipe, par `OrderDrafting`.
 *
 * Deux temps, et les deux sont nécessaires :
 *
 * 1. {@link isClosed}, SANS verrou, en composant la commande : un refus tôt
 *    du client, avant l'intention Stripe et la dérogation ;
 * 2. {@link hold}, SOUS le verrou de la journée, dans la transaction qui écrit
 *    la commande et AVANT elle : l'arrêt qui tomberait entre les deux est vu
 *    ici. Sans ce second temps, le premier ne fermerait pas O5.
 *
 * Il CONSTATE, il ne décide pas : refuser le client ou recevoir la saisie de
 * l'équipe « hors plan » est la règle de l'agrégat (`Order.receiveOffPlan`).
 * Sans journée demandée, rien n'est arrêté. Porte aussi le réglage « jour
 * même » (§8.3) : les deux décident du premier jour qu'on peut demander —
 * par clientèle depuis le lot L4 du circuit du jour J (`sameDayOpenTo`).
 */
@Injectable()
export class OrderPlanGate {
  constructor(
    private readonly plans: ClosedPlansReader,
    private readonly desk: PlanAdmissionDesk,
    private readonly sameDay: SameDayOrderReader,
    private readonly clock: Clock,
    private readonly articles: SameDayArticles,
    private readonly arrests: PlanAwaitingArrestReader,
  ) {}

  /**
   * Le réglage « jour même » de CETTE porte (§8.3 ; par clientèle depuis le
   * lot L4) : sans lui, aujourd'hui — et a fortiori une journée passée — est
   * refusé. Aucun délai n'est codé ici. `at` : l'instant du geste (plan S2,
   * R6) — l'horloge pour la passation et M1.
   *
   * @throws {SameDayOrderClosedError} la journée n'est pas après aujourd'hui, et le réglage ne l'ouvre pas à cette porte.
   */
  async ensureNotTooSoon(day: string | null, door: SameDayDoor, at: Instant): Promise<void> {
    if (day !== null && (await this.isTooSoon(day, door, at))) {
      throw new SameDayOrderClosedError(day);
    }
  }

  /**
   * Le même jugement pour la saisie de l'équipe : le réglage « jour même » ne
   * lui est pas opposé tant que le plan de ce jour attend d'être arrêté à la
   * main — la fournée n'est pas partie, minuit passé ou non.
   *
   * @throws {SameDayOrderClosedError} fermé à cette porte, et le plan n'attend pas.
   */
  async ensureStaffNotTooSoon(day: string | null, door: SameDayDoor, at: Instant): Promise<void> {
    if (
      day !== null &&
      (await this.isTooSoon(day, door, at)) &&
      !(await this.awaitsManualArrest(day))
    ) {
      throw new SameDayOrderClosedError(day);
    }
  }

  /** Le plan de cette journée attend-il un arrêt à la main ? Pour l'équipe seulement. */
  awaitsManualArrest(day: string): Promise<boolean> {
    return this.arrests.awaitsManualArrest(day);
  }

  private async isTooSoon(day: string, door: SameDayDoor, at: Instant): Promise<boolean> {
    return day <= instantToLocal(at).day && !sameDayOpenTo(await this.sameDay.settings(), door);
  }

  /**
   * **Ces articles se commandent-ils pour ce jour, à cette porte ?** — la
   * sélection du jour même des particuliers (décidé par Hugo le 2026-12-26),
   * que la commande soit fabriquée ou prise sur la vitrine. À partir de demain,
   * rien n'est borné. À appeler APRÈS avoir chargé le panier : un article
   * inconnu se refuse pour ce qu'il est.
   *
   * @throws {SameDayArticleClosedError} un article est hors de la sélection.
   */
  async ensureArticlesOpen(
    day: string | null,
    door: SameDayDoor,
    at: Instant,
    skus: readonly string[],
  ): Promise<void> {
    if (day === null || day > instantToLocal(at).day || skus.length === 0) {
      return;
    }
    const closed = notOpenToday(await this.articlesOpenTo(door, at), skus);
    if (closed.length > 0) {
      throw new SameDayArticleClosedError(await this.articles.namesOf(closed));
    }
  }

  /** Les SKU ouverts à cette porte pour le jour de `at` ; `null` : tous. */
  async articlesOpenTo(door: SameDayDoor, at: Instant): Promise<ReadonlySet<string> | null> {
    if (door !== "public_online") {
      return null;
    }
    const { sameDayPublicSelection } = await this.sameDay.settings();
    return this.articles.openTo(door, sameDayPublicSelection, at);
  }

  /** La journée de Paris, à l'horloge du serveur. */
  today(): string {
    return instantToLocal(this.clock.now()).day;
  }

  /** L'heure de Paris `HH:MM`, à l'horloge du serveur — ce que juge un créneau. */
  nowTime(): string {
    return instantToLocal(this.clock.now()).time;
  }

  /** Le plan de la journée est-il arrêté ? Sans verrou : pour refuser tôt. */
  async isClosed(day: string | null): Promise<boolean> {
    if (day === null) {
      return false;
    }
    return (await this.plans.closedBetween(day, day)).length > 0;
  }

  /**
   * Prend le verrou de la journée dans l'unité de travail EN COURS, puis relit
   * l'arrêt. À appeler en premier dans la transaction de la passation : la
   * journée avant toute ligne `orders` (C3.4 ter).
   */
  async hold(day: string | null): Promise<boolean> {
    if (day === null) {
      return false;
    }
    return (await this.desk.admit(ServiceDay.of(day))) === "closed";
  }
}
