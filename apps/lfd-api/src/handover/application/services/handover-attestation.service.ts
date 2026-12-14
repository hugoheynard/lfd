import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import { DurablePublisher } from "../../../platform/outbox/durable-publisher.js";
import { Clock } from "../../../platform/time/clock.js";
import { HandoverOrderLock } from "../../channels/commerce/handover-order.lock.js";
import type { HandoverSubject } from "../../channels/commerce/handover-subject.reader.js";
import { OrderHandover, type HandoverStanding } from "../../domain/entities/order-handover.js";
import type { AfterTheFactDeclaration } from "../../domain/value-objects/handover-after-the-fact.js";
import type { AppError } from "../../../platform/shared/errors/app-error.js";
import { HandoverRefusedError } from "../../domain/errors/handover-errors.js";
import { OrderHandoverRepository } from "../../domain/ports/order-handover.repository.js";
import type { HandoverVia } from "../../domain/services/handover.js";
import { QualityHoldsReader, ShipmentRef } from "../../../production/channels/handover/index.js";
import { isHeldForQuality } from "./quality-hold.js";
import { TransferStatusReader } from "../../../delivery/channels/handover/index.js";
import { transferRefusalOf } from "./transfer-arrival.js";
import {
  afterTheFactAtCounter,
  afterTheFactAtStop,
  ANYWHERE,
  AT_COUNTER,
  CANCELLED_JUST_NOW,
  factOf,
  lostRaceRefusal,
  ruleAt,
  type BuildAttestation,
} from "./handover-attestation-rules.js";

/** Un retrait gravé à l'instant (`LIVE`) ou constaté après coup. */
type HandoverMoment = "live" | "after_the_fact";
const LIVE: HandoverMoment = "live";
const AFTER_THE_FACT: HandoverMoment = "after_the_fact";

/**
 * **Graver un retrait** — le geste commun au scan et à la saisie.
 *
 * ## Pourquoi un service, et pas deux handlers qui se ressemblent
 *
 * Ce qui distingue les deux portes tient en un mot : `scan` ou `manual`. Tout le
 * reste est identique — la même règle d'état, le même arbitrage de course, le
 * même fait publié, la même identité prise sur la session.
 *
 * Un seul corps, pour qu'un champ ajouté un jour ne soit jamais posé que d'un
 * côté. Chaque handler garde **sa** responsabilité — résoudre le sujet, par
 * jeton ou par numéro, et refuser si le sujet n'existe pas —, et délègue le
 * reste. Les règles pures sont dans `handover-attestation-rules.ts`.
 *
 * ## L'attestation et son fait, dans la MÊME transaction
 *
 * L'écriture de l'attestation et celle de `handover.handed_over` dans la boîte
 * d'envoi partent ensemble, ou aucune. Tous les émetteurs passent ici : le
 * comptoir (`attest`, qui ouvre son unité de travail), la porte et les
 * rattrapages (qui rejoignent celle de l'appelant).
 */
@Injectable()
export class HandoverAttestation {
  constructor(
    private readonly handovers: OrderHandoverRepository,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
    private readonly durable: DurablePublisher,
    private readonly holds: QualityHoldsReader,
    private readonly transfers: TransferStatusReader,
    private readonly orderLock: HandoverOrderLock,
  ) {}

  /**
   * Atteste le retrait de la commande (son envoi de rang 1), écrit son fait,
   * et rend l'attestation obtenue — au comptoir. La vue de l'accusé est
   * l'affaire de l'appelant (`HandoverCounterView`).
   *
   * La règle est celle du comptoir (`OrderHandover.attestAtCounter`) : un
   * manque qui attend la décision du superviseur refuse la remise.
   *
   * @throws {HandoverRefusedError} l'état l'interdit, ou un autre poste a gagné.
   */
  async attest(subject: HandoverSubject, by: string, via: HandoverVia): Promise<OrderHandover> {
    const shipment = ShipmentRef.firstOf(subject.orderId);
    try {
      // Le fait n'est écrit que par le GAGNANT : le perdant lève dans
      // l'unité, qui annule tout — sa violation d'unicité a de toute façon
      // condamné la transaction.
      return await this.uow.run(() =>
        this.engrave(subject, shipment, ruleAt(AT_COUNTER, this.now, by, via)),
      );
    } catch (error) {
      // 🔴 **Le geste est refusé, la propagation est réparée.** Le sac est
      // peut-être parti (rien à refaire) sans que le commerce l'ait appris
      // (tout à refaire) : c'est le filet humain, à côté de la boîte d'envoi.
      //
      // On réannonce les attestations EXISTANTES, relues après l'annulation —
      // jamais la nôtre : l'heure et l'auteur sont ceux du vrai retrait, et un
      // perdant de course trouve ainsi celle du gagnant. Puis le refus part tel
      // quel : c'est l'agrégat qui choisit le mot.
      if (error instanceof HandoverRefusedError) {
        await this.uow.run(() => this.reannounceExisting(shipment));
      }
      throw error;
    }
  }

  /**
   * **Atteste dans l'unité de travail de l'appelant** (`a-la-porte.md`, B1,
   * AP-D1) — la remise à la porte, dans celle du livreur : la même règle, le
   * même arbitrage de course, et le fait écrit dans la même transaction que la
   * clôture de l'arrêt. Une clôture qui échoue n'écrit donc ni attestation, ni
   * fait. Un refus ne réannonce rien ici : l'unité échoue en entier.
   *
   * @throws {HandoverRefusedError} l'état l'interdit, ou un autre poste a gagné.
   */
  async attestQuietly(
    subject: HandoverSubject,
    rank: number,
    by: string,
    via: HandoverVia,
  ): Promise<OrderHandover> {
    const shipment = ShipmentRef.of(subject.orderId, rank);
    return this.uow.run(() => this.engrave(subject, shipment, ruleAt(ANYWHERE, this.now, by, via)));
  }

  /**
   * **Le retrait enregistré après coup** par la comptabilité, dans l'unité de
   * travail de l'appelant : le même verrou de la commande, la même course
   * tranchée par la base, le même fait `handover.handed_over` — qui porte
   * l'instant déclaré, que le commerce lit pour poser le jour de réception.
   * L'enregistrement est daté par l'horloge ; un refus ne réannonce rien,
   * l'unité de l'appelant échoue en entier.
   *
   * @throws {HandoverRefusedError} l'état l'interdit, ou un autre poste a gagné.
   * @throws {AfterTheFactDeclarationError} l'heure ou le motif sont hors bornes.
   */
  async attestAfterTheFact(
    subject: HandoverSubject,
    declaration: AfterTheFactDeclaration,
    by: string,
    everOnRound: boolean,
  ): Promise<OrderHandover> {
    const shipment = ShipmentRef.firstOf(subject.orderId);
    return this.uow.run(() =>
      this.engrave(
        subject,
        shipment,
        afterTheFactAtCounter(declaration, by, this.now, everOnRound),
        AFTER_THE_FACT,
      ),
    );
  }

  /**
   * **La remise à la porte constatée après coup** depuis l'arrêt resté
   * ouvert d'une tournée partie (`le-pointage-et-les-rattrapages.md`),
   * dans l'unité de travail de la livraison — qui tient déjà le verrou de la
   * tournée : la commande se verrouille ensuite, l'ordre de la remise à la
   * porte. La même course et le même fait que tout retrait ; la règle est
   * celle de la porte (`OrderHandover.attestAfterTheFactAtStop`).
   *
   * @throws {HandoverRefusedError} l'état l'interdit, ou un autre poste a gagné.
   * @throws {AfterTheFactDeclarationError} l'heure ou le motif sont hors bornes.
   */
  async attestAfterTheFactAtStop(
    subject: HandoverSubject,
    declaration: AfterTheFactDeclaration,
    by: string,
    departedAt: Date,
  ): Promise<OrderHandover> {
    const shipment = ShipmentRef.firstOf(subject.orderId);
    return this.uow.run(() =>
      this.engrave(
        subject,
        shipment,
        afterTheFactAtStop(declaration, by, this.now, departedAt),
        AFTER_THE_FACT,
      ),
    );
  }

  /**
   * Réannonce une attestation déjà gravée — un fait NEUF, sans rien réécrire.
   * Rejoint l'unité de travail de l'appelant (le rejeu d'un arrêt à la porte).
   */
  async reannounce(handover: OrderHandover): Promise<void> {
    await this.uow.run(() => this.durable.publish(factOf(handover, this.clock.now())));
  }

  /**
   * **Juge le retrait sans rien écrire** (plan
   * `documentation/commandes/reliquat/reliquat.md`, §2.2.2,
   * étape 2 — Hugo, 2026-11-03) : la même règle que {@link attest}, lue
   * sous le même verrou de la commande, dans l'unité de travail de
   * l'appelant. Le départ incomplet au comptoir la pose AVANT d'écrire sa
   * décision : un client parti sans rien ne doit pas laisser derrière lui
   * une décision définitive.
   *
   * @throws {HandoverRefusedError} @throws {TransferNotReceivedError}
   * @throws {TransferNotYetComposedError}
   */
  async vet(subject: HandoverSubject, rank: number, by: string, via: HandoverVia): Promise<void> {
    const shipment = ShipmentRef.of(subject.orderId, rank);
    await this.uow.run(() => this.judge(subject, shipment, ruleAt(ANYWHERE, this.now, by, via)));
  }

  /**
   * **La règle, sans verrou ni écriture** — la phrase du refus que
   * {@link vet} lèverait, ou `null` (lot C1b, plan
   * `documentation/commandes/reliquat/reliquat.md`, §2.2.1 —
   * Hugo, 2026-11-03). Un aperçu, pas une promesse : le geste rejuge sous le
   * verrou de la commande.
   */
  async refusalOf(subject: HandoverSubject, rank: number): Promise<string | null> {
    const shipment = ShipmentRef.of(subject.orderId, rank);
    const { standing, transfer } = await this.standingOf(subject, shipment);
    return transfer?.message ?? OrderHandover.refusalOf(subject, shipment.rank, standing);
  }

  /**
   * La règle, par envoi (L4b) : le verrou de la COMMANDE d'abord — commun
   * avec l'annulation, quel que soit le rang : une commande annulée n'a plus
   * d'envoi à remettre —, puis « déjà retiré » lu sur CET envoi.
   */
  private async engrave(
    subject: HandoverSubject,
    shipment: ShipmentRef,
    build: BuildAttestation,
    moment: HandoverMoment = LIVE,
  ): Promise<OrderHandover> {
    const handover = await this.judge(subject, shipment, build, moment);
    const won = await this.handovers.attest(handover);
    if (!won) {
      // On ne réécrit rien — l'attestation de l'autre est peut-être la FORTE —,
      // et on lève : l'unité de travail est déjà condamnée par l'unicité.
      throw lostRaceRefusal(shipment);
    }

    await this.durable.publish(factOf(handover, null));
    return handover;
  }

  /** L'attestation que la règle accepte, construite sans être écrite. */
  private async judge(
    subject: HandoverSubject,
    shipment: ShipmentRef,
    build: BuildAttestation,
    moment: HandoverMoment = LIVE,
  ): Promise<OrderHandover> {
    const current = await this.lockOrder(subject);
    const { standing, transfer } = await this.standingOf(subject, shipment);
    if (transfer !== null && moment === LIVE) {
      throw transfer;
    }
    // L'agrégat refuse ici — commande annulée, pas encore passée, déjà
    // retirée, retenue au contrôle — et, au comptoir, un manque qui attend
    // la décision du superviseur (lu sur le sujet, hors du verrou : une
    // vérification, comme la retenue).
    return build(current, shipment.rank, standing);
  }

  /** L'instant du geste, lu à la construction de l'attestation. */
  private readonly now = (): Date => this.clock.now();

  /**
   * Ce que la règle lit hors du sujet — partagé par le geste et l'aperçu.
   *
   * 🔴 La retenue est lue ici, AVANT l'écriture et sans verrou commun avec le
   * contrôle : un blocage rendu dans l'intervalle laisse partir le sac. C'est
   * une vérification, pas une interdiction (`le-controle-qualite.md`, D4,
   * « La course »). Séquentiel, pas `Promise.all` : sous une unité de
   * travail, les lectures partageraient le client de la transaction, que `pg`
   * file en silence.
   *
   * Pas de remise d'une commande dont le transfert n'a pas été reçu au site —
   * sauf un retrait constaté après coup : la marchandise est déjà partie, et
   * le constat dit ce qui s'est passé, pas ce que le site a pointé (décidé
   * par Hugo le 2026-12-14).
   * Une commande déjà retirée passe à l'agrégat, qui dit « déjà retirée » :
   * le transfert n'est lu que pour un envoi pas encore retiré.
   */
  private async standingOf(
    subject: HandoverSubject,
    shipment: ShipmentRef,
  ): Promise<{ readonly standing: HandoverStanding; readonly transfer: AppError | null }> {
    const existing = await this.handovers.findByShipment(shipment);
    const qualityHold = await isHeldForQuality(this.holds, subject);
    const transfer = existing === null ? await transferRefusalOf(this.transfers, subject) : null;
    return {
      standing: { handedOverAt: existing === null ? null : existing.handedOverAt, qualityHold },
      transfer,
    };
  }

  /**
   * **Le verrou commun avec l'annulation** : la ligne `orders` d'abord,
   * l'état relu sous elle. Une annulation validée pendant l'attente se voit
   * ici, et le retrait refuse en la nommant. Dans l'autre ordre, l'annulation
   * attend ce verrou, puis trouve l'attestation et refuse : remise et
   * annulation ne passent jamais toutes les deux.
   */
  private async lockOrder(subject: HandoverSubject): Promise<HandoverSubject> {
    const status = await this.orderLock.lockForHandover(subject.orderId);
    if (status === "cancelled" && subject.status !== "cancelled") {
      throw new HandoverRefusedError(CANCELLED_JUST_NOW);
    }
    return status === null ? subject : { ...subject, status };
  }

  /**
   * Réannonce l'attestation en base, ou ne fait rien s'il n'y en a pas.
   *
   * Sans danger, et c'est ce qui permet de l'appeler sur tous les refus sans y
   * réfléchir : `markFulfilled` est conditionné par `handedOverAt: null` côté
   * commerce, donc un fait rejoué qui a déjà été traité n'écrit rien et
   * n'écrit pas de second `order.fulfilled` — ni point, ni ligne de journal.
   */
  private async reannounceExisting(shipment: ShipmentRef): Promise<void> {
    const existing = await this.handovers.findByShipment(shipment);
    if (existing !== null) {
      await this.durable.publish(factOf(existing, this.clock.now()));
    }
  }
}
